"use client";

import { useEffect, useState } from "react";
import { getAuth } from "firebase/auth";
import {
  formatEurFromCents,
  formatUtcIsoToParisLocalInput,
  PricingConfigDoc,
  PromoCodeDoc,
  PublicPricingSnapshot,
  ScheduledSale,
  SkuId,
} from "../lib/pricingTypes";
import { invalidateClientPricingCache } from "../lib/usePricing";

interface MerchantProductState {
  skuId: string;
  offerId: string;
  productName: string;
  lifecycleState: "not_configured" | "transmitted" | "processed" | "approved" | "live" | "disapproved" | "error";
  httpStatus: number;
  priceSentCents: number;
  salePriceSentCents: number | null;
  reportingContexts?: Array<{ context: string; state: string }>;
  itemIssues?: Array<{ code: string; severity: string; description: string }>;
  errorMessage?: string;
  syncedAt: string;
}

interface SyncStatusView {
  lastSyncAt: string | null;
  lastTrigger: string | null;
  cacheRevalidatedAt: string | null;
  indexNow: {
    status: "idle" | "ok" | "error";
    httpStatus: number;
    submittedUrls: string[];
    errorMessage?: string;
    syncedAt: string | null;
  };
  merchantProducts: Record<"porte_clef_qr" | "porte_clef_nfc", MerchantProductState | null>;
  pendingQueueCount: number;
}

interface HistoryRow {
  id: string;
  skuId: SkuId;
  previousBaseCents: number;
  newBaseCents: number;
  previousEffectiveCents: number;
  newEffectiveCents: number;
  reason: string;
  changedBy: string;
  changedAt: string;
}

const SKU_ORDER: SkuId[] = [
  "porte_clef_qr",
  "porte_clef_nfc",
  "numerique_7j",
  "numerique_1an",
  "numerique_2ans",
  "option_smart",
];

const LIFECYCLE_BADGE: Record<
  MerchantProductState["lifecycleState"],
  { label: string; color: string }
> = {
  not_configured: { label: "En attente d'identifiants", color: "#d4a857" },
  transmitted: { label: "Transmis à Google", color: "#5ea6e8" },
  processed: { label: "Traité par Google", color: "#8ac96e" },
  approved: { label: "Approuvé", color: "#57c88a" },
  live: { label: "Diffusé (Live)", color: "#57c88a" },
  disapproved: { label: "Refusé", color: "#e05580" },
  error: { label: "Erreur API", color: "#e07040" },
};

function toLocalDatetimeInput(iso?: string | null): string {
  return formatUtcIsoToParisLocalInput(iso);
}

export default function AdminPricingPanel({ accent }: { accent: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"skus" | "promos" | "merchant" | "history">("skus");
  const [loading, setLoading] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [config, setConfig] = useState<PricingConfigDoc | null>(null);
  const [snapshot, setSnapshot] = useState<PublicPricingSnapshot | null>(null);
  const [promos, setPromos] = useState<PromoCodeDoc[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatusView | null>(null);

  // États d'édition par SKU
  const [skuEdits, setSkuEdits] = useState<
    Record<
      string,
      {
        baseEur: string;
        saleEnabled: boolean;
        saleType: "amount" | "percent";
        saleValueStr: string;
        startsAtLocal: string;
        endsAtLocal: string;
        label: string;
      }
    >
  >({});

  // Formulaire nouveau code promo / coupon unique
  const [promoKind, setPromoKind] = useState<"public" | "single_use">("public");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoDiscountType, setPromoDiscountType] = useState<"percent" | "amount">("percent");
  const [promoValueInput, setPromoValueInput] = useState("10");
  const [promoAppliesPorteClef, setPromoAppliesPorteClef] = useState(true);
  const [promoAppliesNumerique, setPromoAppliesNumerique] = useState(true);
  const [promoStartsLocal, setPromoStartsLocal] = useState(() => toLocalDatetimeInput(new Date().toISOString()));
  const [promoEndsLocal, setPromoEndsLocal] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString())
  );
  const [promoSyncMerchant, setPromoSyncMerchant] = useState(false);
  const [promoLongTitle, setPromoLongTitle] = useState("");

  // Configuration Google Merchant API v1 (pré-remplie avec VOSEKKO - Catalogue API)
  const [merchantAccountId, setMerchantAccountId] = useState("5923535698");
  const [merchantProductDsId, setMerchantProductDsId] = useState("10801957823");
  const [merchantPromoDsId, setMerchantPromoDsId] = useState("");
  const [merchantDevEmail, setMerchantDevEmail] = useState("vosekko@outlook.com");
  const [merchantClientEmail, setMerchantClientEmail] = useState("");
  const [merchantConfigured, setMerchantConfigured] = useState(false);
  const [gcpRegisteredAt, setGcpRegisteredAt] = useState<string | null>(null);

  const getIdToken = async () => {
    const u = getAuth().currentUser;
    return u ? await u.getIdToken() : "";
  };

  const hydrateSkuEdits = (cfg: PricingConfigDoc) => {
    const map: typeof skuEdits = {};
    for (const id of SKU_ORDER) {
      const s = cfg.skus[id];
      if (!s) continue;
      const sale = s.scheduledSale;
      map[id] = {
        baseEur: (s.basePriceCents / 100).toFixed(2),
        saleEnabled: Boolean(sale?.enabled),
        saleType: sale?.type ?? "percent",
        saleValueStr: sale
          ? sale.type === "amount"
            ? (sale.value / 100).toFixed(2)
            : String(sale.value)
          : "10",
        startsAtLocal: toLocalDatetimeInput(sale?.startsAt ?? new Date().toISOString()),
        endsAtLocal: toLocalDatetimeInput(
          sale?.endsAt ?? new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString()
        ),
        label: sale?.label ?? "",
      };
    }
    setSkuEdits(map);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const d = await res.json();
      setConfig(d.config);
      setSnapshot(d.snapshot);
      setPromos(d.promos ?? []);
      setHistory(d.history ?? []);
      setSyncStatus(d.syncStatus ?? null);
      if (d.config) hydrateSkuEdits(d.config);
      if (d.merchantConfig) {
        setMerchantConfigured(Boolean(d.merchantConfig.configured));
        setMerchantAccountId(d.merchantConfig.accountId ?? "");
        setMerchantProductDsId(d.merchantConfig.productDataSourceId ?? "");
        setMerchantPromoDsId(d.merchantConfig.promotionDataSourceId ?? "");
        setMerchantDevEmail(d.merchantConfig.developerEmail ?? "vosekko@outlook.com");
        setMerchantClientEmail(d.merchantConfig.clientEmail ?? "");
        setGcpRegisteredAt(d.merchantConfig.gcpRegisteredAt ?? null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && !config) {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSaveSku = async (skuId: SkuId) => {
    const edit = skuEdits[skuId];
    if (!edit) return;
    const baseCents = Math.round(parseFloat(edit.baseEur.replace(",", ".")) * 100);
    let scheduledSale: ScheduledSale | null = null;
    if (edit.saleEnabled) {
      const rawVal = parseFloat(edit.saleValueStr.replace(",", "."));
      const value = edit.saleType === "amount" ? Math.round(rawVal * 100) : Math.round(rawVal);
      scheduledSale = {
        enabled: true,
        type: edit.saleType,
        value,
        startsAt: edit.startsAtLocal,
        endsAt: edit.endsAtLocal,
        label: edit.label.trim() || undefined,
      };
    }
    setBusyMsg(`Enregistrement et synchronisation de ${skuId}…`);
    setStatusFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "updateSku",
          skuId,
          basePriceCents: baseCents,
          scheduledSale,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setStatusFeedback({ ok: false, text: d.error || "Erreur lors de la sauvegarde." });
      } else {
        setConfig(d.config);
        setSnapshot(d.snapshot);
        setSyncStatus(d.syncStatus);
        setHistory(d.history ?? []);
        invalidateClientPricingCache();
        setStatusFeedback({
          ok: true,
          text: "Tarif enregistré. Cache, JSON-LD, Stripe, Google Merchant API v1 et IndexNow synchronisés.",
        });
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCreatePromo = async (generateSingleUse = false) => {
    setBusyMsg("Création du code promotionnel…");
    setStatusFeedback(null);
    try {
      const token = await getIdToken();
      const rawVal = parseFloat(promoValueInput.replace(",", "."));
      const value = promoDiscountType === "amount" ? Math.round(rawVal * 100) : Math.round(rawVal);
      const appliesTo: Array<"porteClef" | "numerique"> = [];
      if (promoAppliesPorteClef) appliesTo.push("porteClef");
      if (promoAppliesNumerique) appliesTo.push("numerique");

      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "upsertPromo",
          promo: {
            code: promoCodeInput,
            generateSingleUse,
            kind: generateSingleUse ? "single_use" : promoKind,
            discountType: promoDiscountType,
            value,
            appliesTo,
            startsAt: promoStartsLocal,
            endsAt: promoEndsLocal,
            syncToMerchantPromotions:
              !generateSingleUse && promoKind === "public" && promoAppliesPorteClef && promoSyncMerchant,
            longTitle: promoLongTitle,
          },
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setStatusFeedback({ ok: false, text: d.error || "Erreur lors de la création du code." });
      } else {
        setPromos(d.promos ?? []);
        setPromoCodeInput("");
        setStatusFeedback({
          ok: true,
          text: `Code ${d.promo?.code} créé (${d.promo?.kind === "single_use" ? "coupon unique" : "public"}).`,
        });
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const handleTogglePromo = async (code: string, active: boolean) => {
    const token = await getIdToken();
    const res = await fetch("/api/admin/pricing", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: "togglePromo", code, active }),
    });
    if (res.ok) {
      const d = await res.json();
      setPromos(d.promos ?? []);
    }
  };

  const handleSaveMerchant = async () => {
    setBusyMsg("Enregistrement des identifiants Google Merchant API v1…");
    setStatusFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "saveMerchantConfig",
          merchantConfig: {
            accountId: merchantAccountId,
            productDataSourceId: merchantProductDsId,
            promotionDataSourceId: merchantPromoDsId,
            developerEmail: merchantDevEmail,
          },
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setStatusFeedback({ ok: false, text: d.error || "Erreur de sauvegarde Merchant." });
      } else {
        setMerchantConfigured(Boolean(d.merchantConfig?.configured));
        setStatusFeedback({ ok: true, text: "Configuration Google Merchant API v1 enregistrée côté serveur." });
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRegisterGcp = async () => {
    setBusyMsg("Enregistrement du projet GCP auprès de Merchant API v1 (registerGcp)…");
    setStatusFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "registerGcp" }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) {
        setStatusFeedback({ ok: false, text: d.error || "Échec de registerGcp." });
      } else {
        setGcpRegisteredAt(new Date().toISOString());
        setStatusFeedback({ ok: true, text: "Projet Google Cloud enregistré avec succès auprès de Merchant API v1." });
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const handleManualSync = async () => {
    setBusyMsg("Synchronisation complète (Cache + Merchant API v1 + IndexNow)…");
    setStatusFeedback(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "syncNow" }),
      });
      const d = await res.json();
      if (res.ok && d.syncStatus) {
        setSyncStatus(d.syncStatus);
        invalidateClientPricingCache();
        setStatusFeedback({ ok: true, text: "Synchronisation exécutée." });
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRefreshMerchantStatuses = async () => {
    setBusyMsg("Vérification des statuts d'approbation dans Google Merchant Center…");
    try {
      const token = await getIdToken();
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "inspectMerchantStatus" }),
      });
      const d = await res.json();
      if (res.ok && d.syncStatus) setSyncStatus(d.syncStatus);
    } finally {
      setBusyMsg(null);
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: "8px 11px",
    borderRadius: 9,
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.12)",
    color: "#f0e8d8",
    fontFamily: "Georgia, serif",
    fontSize: 12.5,
    outline: "none",
  };

  return (
    <div
      style={{
        marginTop: 22,
        marginBottom: 28,
        borderRadius: 20,
        border: `1px solid ${accent}38`,
        background: "rgba(20,16,24,0.72)",
        overflow: "hidden",
      }}
    >
      {/* En-tête accordéon */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          padding: "18px 22px",
          background: "none",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          color: "#f0e8d8",
          textAlign: "left",
        }}
      >
        <div>
          <span
            className="ekko-serif"
            style={{
              fontSize: 10,
              letterSpacing: "0.28em",
              textTransform: "uppercase",
              color: accent,
              display: "block",
              marginBottom: 4,
            }}
          >
            Administration · Temps réel
          </span>
          <span className="ekko-serif" style={{ fontSize: 18, fontWeight: 500 }}>
            Tarifs, promotions programmées &amp; Google Merchant API v1
          </span>
        </div>
        <span className="ekko-serif" style={{ fontSize: 13, color: accent }}>
          {open ? "Fermer ▲" : "Ouvrir ▼"}
        </span>
      </button>

      {open && (
        <div style={{ padding: "0 22px 24px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          {/* Barre de statuts de synchronisation */}
          <div
            style={{
              marginTop: 16,
              marginBottom: 18,
              padding: "14px 16px",
              borderRadius: 14,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid rgba(201,169,110,0.18)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.75)" }}>
                Dernière synchro :{" "}
                <strong style={{ color: "#f0e8d8" }}>
                  {syncStatus?.lastSyncAt
                    ? new Date(syncStatus.lastSyncAt).toLocaleString("fr-FR")
                    : "Aucune modification récente"}
                </strong>
                {syncStatus?.pendingQueueCount ? ` · ${syncStatus.pendingQueueCount} tâche(s) en file de reprise` : ""}
              </span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleManualSync}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 999,
                    cursor: "pointer",
                    background: `${accent}22`,
                    border: `1px solid ${accent}60`,
                    color: "#f0e8d8",
                    fontFamily: "Georgia, serif",
                    fontSize: 11.5,
                  }}
                >
                  ↻ Synchroniser maintenant
                </button>
                <button
                  type="button"
                  onClick={handleRefreshMerchantStatuses}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 999,
                    cursor: "pointer",
                    background: "rgba(255,255,255,0.05)",
                    border: "1px solid rgba(255,255,255,0.14)",
                    color: "rgba(240,232,216,0.8)",
                    fontFamily: "Georgia, serif",
                    fontSize: 11.5,
                  }}
                >
                  Vérifier statut Google Merchant
                </button>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 11.5, fontFamily: "Georgia, serif" }}>
              <span style={{ padding: "4px 10px", borderRadius: 999, background: "rgba(87,200,138,0.12)", color: "#57c88a" }}>
                ✓ Cache &amp; JSON-LD actifs
              </span>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  background:
                    syncStatus?.indexNow?.status === "error"
                      ? "rgba(224,112,64,0.15)"
                      : "rgba(87,200,138,0.12)",
                  color: syncStatus?.indexNow?.status === "error" ? "#e07040" : "#57c88a",
                }}
              >
                IndexNow : {syncStatus?.indexNow?.status === "ok" ? `HTTP ${syncStatus.indexNow.httpStatus}` : syncStatus?.indexNow?.status ?? "Prêt"}
              </span>
              {(["porte_clef_qr", "porte_clef_nfc"] as const).map((k) => {
                const detail = syncStatus?.merchantProducts?.[k];
                const st = detail?.lifecycleState ?? (merchantConfigured ? "transmitted" : "not_configured");
                const badge = LIFECYCLE_BADGE[st] ?? LIFECYCLE_BADGE.not_configured;
                return (
                  <span
                    key={k}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: `${badge.color}18`,
                      border: `1px solid ${badge.color}45`,
                      color: badge.color,
                    }}
                  >
                    Merchant {k === "porte_clef_qr" ? "QR" : "QR+NFC"} : {badge.label}
                  </span>
                );
              })}
            </div>
          </div>

          {busyMsg && (
            <p className="ekko-serif" style={{ fontSize: 12, color: accent, marginBottom: 10 }}>
              ⏳ {busyMsg}
            </p>
          )}
          {statusFeedback && (
            <p
              className="ekko-serif"
              style={{
                fontSize: 12,
                color: statusFeedback.ok ? "#57c88a" : "#e07040",
                padding: "8px 12px",
                borderRadius: 10,
                background: statusFeedback.ok ? "rgba(87,200,138,0.08)" : "rgba(224,112,64,0.1)",
                marginBottom: 12,
              }}
            >
              {statusFeedback.text}
            </p>
          )}

          {/* Onglets */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
            {([
              { id: "skus" as const, label: "Tarifs & Promos programmées" },
              { id: "promos" as const, label: `Codes & Coupons (${promos.length})` },
              { id: "merchant" as const, label: "Google Merchant API v1" },
              { id: "history" as const, label: `Historique (${history.length})` },
            ]).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 999,
                  cursor: "pointer",
                  background: tab === t.id ? `${accent}25` : "rgba(255,255,255,0.04)",
                  border: `1px solid ${tab === t.id ? accent : "rgba(255,255,255,0.08)"}`,
                  color: tab === t.id ? "#f0e8d8" : "rgba(240,232,216,0.55)",
                  fontFamily: "Georgia, serif",
                  fontSize: 12,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loading && !config ? (
            <p className="ekko-serif" style={{ fontSize: 13, color: "rgba(240,232,216,0.5)" }}>
              Chargement des tarifs…
            </p>
          ) : null}

          {/* ONGLET 1 : TARIFS & PROMOTIONS PROGRAMMÉES */}
          {tab === "skus" && config && snapshot && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {SKU_ORDER.map((skuId) => {
                const resolved = snapshot.skus[skuId];
                const edit = skuEdits[skuId];
                if (!resolved || !edit) return null;
                return (
                  <div
                    key={skuId}
                    style={{
                      padding: "16px 18px",
                      borderRadius: 14,
                      background: "rgba(255,255,255,0.025)",
                      border: "1px solid rgba(255,255,255,0.08)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <span className="ekko-serif" style={{ fontSize: 15, color: "#f0e8d8", fontWeight: 500 }}>
                          {resolved.name}
                        </span>
                        <span className="ekko-serif" style={{ fontSize: 11.5, color: "rgba(240,232,216,0.45)", marginLeft: 10 }}>
                          Actuel affiché : <strong style={{ color: accent }}>{formatEurFromCents(resolved.effectivePriceCents)}</strong>
                          {resolved.lowest30dCents !== null
                            ? ` · Plus bas 30j réel : ${formatEurFromCents(resolved.lowest30dCents)}`
                            : ""}
                        </span>
                      </div>
                      <span
                        className="ekko-serif"
                        style={{
                          fontSize: 11,
                          padding: "3px 10px",
                          borderRadius: 999,
                          background:
                            resolved.saleState === "active"
                              ? "rgba(87,200,138,0.16)"
                              : resolved.saleState === "scheduled"
                                ? "rgba(94,166,232,0.16)"
                                : "rgba(255,255,255,0.06)",
                          color:
                            resolved.saleState === "active"
                              ? "#57c88a"
                              : resolved.saleState === "scheduled"
                                ? "#5ea6e8"
                                : "rgba(240,232,216,0.5)",
                        }}
                      >
                        {resolved.saleState === "active"
                          ? "Promotion active"
                          : resolved.saleState === "scheduled"
                            ? "Promotion programmée"
                            : resolved.saleState === "expired"
                              ? "Promotion terminée"
                              : "Tarif standard"}
                      </span>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                      <label className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.7)", display: "flex", alignItems: "center", gap: 6 }}>
                        Prix de base (€ TTC) :
                        <input
                          type="number"
                          step="0.01"
                          value={edit.baseEur}
                          onChange={(e) =>
                            setSkuEdits((prev) => ({
                              ...prev,
                              [skuId]: { ...prev[skuId], baseEur: e.target.value },
                            }))
                          }
                          style={{ ...inputStyle, width: 95 }}
                        />
                      </label>

                      <label className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.75)", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={edit.saleEnabled}
                          onChange={(e) =>
                            setSkuEdits((prev) => ({
                              ...prev,
                              [skuId]: { ...prev[skuId], saleEnabled: e.target.checked },
                            }))
                          }
                          style={{ accentColor: accent }}
                        />
                        Programmer une promotion (salePrice)
                      </label>
                    </div>

                    {edit.saleEnabled && (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <div>
                          <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                            Type de remise
                          </label>
                          <select
                            value={edit.saleType}
                            onChange={(e) =>
                              setSkuEdits((prev) => ({
                                ...prev,
                                [skuId]: { ...prev[skuId], saleType: e.target.value as "amount" | "percent" },
                              }))
                            }
                            style={{ ...inputStyle, width: "100%" }}
                          >
                            <option value="percent" style={{ background: "#141018" }}>Pourcentage (%)</option>
                            <option value="amount" style={{ background: "#141018" }}>Montant en euros (€)</option>
                          </select>
                        </div>

                        <div>
                          <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                            Valeur ({edit.saleType === "percent" ? "%" : "€"})
                          </label>
                          <input
                            type="number"
                            step={edit.saleType === "percent" ? "1" : "0.01"}
                            value={edit.saleValueStr}
                            onChange={(e) =>
                              setSkuEdits((prev) => ({
                                ...prev,
                                [skuId]: { ...prev[skuId], saleValueStr: e.target.value },
                              }))
                            }
                            style={{ ...inputStyle, width: "100%" }}
                          />
                        </div>

                        <div>
                          <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                            Début (date &amp; heure)
                          </label>
                          <input
                            type="datetime-local"
                            value={edit.startsAtLocal}
                            onChange={(e) =>
                              setSkuEdits((prev) => ({
                                ...prev,
                                [skuId]: { ...prev[skuId], startsAtLocal: e.target.value },
                              }))
                            }
                            style={{ ...inputStyle, width: "100%" }}
                          />
                        </div>

                        <div>
                          <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                            Fin (date &amp; heure)
                          </label>
                          <input
                            type="datetime-local"
                            value={edit.endsAtLocal}
                            onChange={(e) =>
                              setSkuEdits((prev) => ({
                                ...prev,
                                [skuId]: { ...prev[skuId], endsAtLocal: e.target.value },
                              }))
                            }
                            style={{ ...inputStyle, width: "100%" }}
                          />
                        </div>
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        onClick={() => handleSaveSku(skuId)}
                        style={{
                          padding: "8px 18px",
                          borderRadius: 10,
                          cursor: "pointer",
                          background: `linear-gradient(135deg, ${accent}50, ${accent}80)`,
                          border: `1px solid ${accent}`,
                          color: "#fff",
                          fontFamily: "Georgia, serif",
                          fontSize: 12,
                          fontWeight: 500,
                        }}
                      >
                        Enregistrer &amp; synchroniser
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ONGLET 2 : CODES PROMO PUBLICS & COUPONS UNIQUES */}
          {tab === "promos" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div
                style={{
                  padding: "16px 18px",
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <span className="ekko-serif" style={{ fontSize: 14, color: "#f0e8d8", fontWeight: 500 }}>
                  Créer un code promotionnel ou générer un coupon individuel à usage unique
                </span>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                  <div>
                    <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                      Type de code
                    </label>
                    <select
                      value={promoKind}
                      onChange={(e) => setPromoKind(e.target.value as "public" | "single_use")}
                      style={{ ...inputStyle, width: "100%" }}
                    >
                      <option value="public" style={{ background: "#141018" }}>Code public</option>
                      <option value="single_use" style={{ background: "#141018" }}>Coupon individuel (1 utilisation)</option>
                    </select>
                  </div>

                  <div>
                    <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                      Code (ex: NOEL10)
                    </label>
                    <input
                      type="text"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                      placeholder="Laisser vide si auto-généré"
                      style={{ ...inputStyle, width: "100%" }}
                    />
                  </div>

                  <div>
                    <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                      Remise
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        type="number"
                        step="0.01"
                        value={promoValueInput}
                        onChange={(e) => setPromoValueInput(e.target.value)}
                        style={{ ...inputStyle, width: "60%" }}
                      />
                      <select
                        value={promoDiscountType}
                        onChange={(e) => setPromoDiscountType(e.target.value as "percent" | "amount")}
                        style={{ ...inputStyle, width: "40%" }}
                      >
                        <option value="percent" style={{ background: "#141018" }}>%</option>
                        <option value="amount" style={{ background: "#141018" }}>€</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                      Début de validité
                    </label>
                    <input
                      type="datetime-local"
                      value={promoStartsLocal}
                      onChange={(e) => setPromoStartsLocal(e.target.value)}
                      style={{ ...inputStyle, width: "100%" }}
                    />
                  </div>

                  <div>
                    <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                      Fin de validité
                    </label>
                    <input
                      type="datetime-local"
                      value={promoEndsLocal}
                      onChange={(e) => setPromoEndsLocal(e.target.value)}
                      style={{ ...inputStyle, width: "100%" }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
                  <label className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.75)", display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={promoAppliesPorteClef} onChange={(e) => setPromoAppliesPorteClef(e.target.checked)} style={{ accentColor: accent }} />
                    Porte-clé
                  </label>
                  <label className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.75)", display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={promoAppliesNumerique} onChange={(e) => setPromoAppliesNumerique(e.target.checked)} style={{ accentColor: accent }} />
                    Vocapsule numérique
                  </label>
                  {promoKind === "public" && promoAppliesPorteClef && (
                    <label className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.75)", display: "flex", alignItems: "center", gap: 6 }}>
                      <input type="checkbox" checked={promoSyncMerchant} onChange={(e) => setPromoSyncMerchant(e.target.checked)} style={{ accentColor: accent }} />
                      Publier sur Google Merchant Promotions API v1 (porte-clés)
                    </label>
                  )}
                </div>

                {promoKind === "public" && promoAppliesPorteClef && promoSyncMerchant && (
                  <input
                    type="text"
                    value={promoLongTitle}
                    onChange={(e) => setPromoLongTitle(e.target.value)}
                    placeholder="Titre Google Merchant Promotions (max 60 caractères, optionnel)"
                    style={{ ...inputStyle, width: "100%" }}
                  />
                )}

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => handleCreatePromo(false)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      cursor: "pointer",
                      background: `${accent}30`,
                      border: `1px solid ${accent}`,
                      color: "#f0e8d8",
                      fontFamily: "Georgia, serif",
                      fontSize: 12,
                    }}
                  >
                    Créer ce code
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreatePromo(true)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      cursor: "pointer",
                      background: "rgba(255,255,255,0.06)",
                      border: "1px solid rgba(255,255,255,0.16)",
                      color: "#f0e8d8",
                      fontFamily: "Georgia, serif",
                      fontSize: 12,
                    }}
                  >
                    ⚡ Générer un coupon unique aléatoire (EKKO-XXXXXX)
                  </button>
                </div>
              </div>

              {/* Liste des codes */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {promos.map((p) => (
                  <div
                    key={p.code}
                    style={{
                      padding: "12px 16px",
                      borderRadius: 12,
                      background: "rgba(255,255,255,0.02)",
                      border: "1px solid rgba(255,255,255,0.07)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div>
                      <span className="ekko-serif" style={{ fontSize: 14, color: accent, fontWeight: 600 }}>
                        {p.code}
                      </span>
                      <span className="ekko-serif" style={{ fontSize: 12, color: "rgba(240,232,216,0.7)", marginLeft: 10 }}>
                        {p.discountType === "percent" ? `-${p.value} %` : `-${formatEurFromCents(p.value)}`} ·{" "}
                        {p.kind === "single_use" ? "Usage unique" : "Public"} · Utilisé {p.redeemedCount}
                        {p.maxRedemptions !== null ? `/${p.maxRedemptions}` : ""} fois
                      </span>
                      {p.syncToMerchantPromotions && (
                        <span className="ekko-serif" style={{ fontSize: 11, color: "#5ea6e8", marginLeft: 10 }}>
                          [Merchant Promotions : {p.merchantStatus ?? "non transmis"}]
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTogglePromo(p.code, !p.active)}
                      style={{
                        padding: "5px 12px",
                        borderRadius: 999,
                        cursor: "pointer",
                        background: p.active ? "rgba(87,200,138,0.15)" : "rgba(255,255,255,0.05)",
                        border: `1px solid ${p.active ? "#57c88a" : "rgba(255,255,255,0.12)"}`,
                        color: p.active ? "#57c88a" : "rgba(240,232,216,0.45)",
                        fontFamily: "Georgia, serif",
                        fontSize: 11,
                      }}
                    >
                      {p.active ? "Actif (désactiver)" : "Inactif (réactiver)"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ONGLET 3 : CONFIGURATION GOOGLE MERCHANT API V1 + REGISTER GCP */}
          {tab === "merchant" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <p className="ekko-serif" style={{ fontSize: 12.5, color: "rgba(240,232,216,0.65)", lineHeight: 1.65, margin: 0 }}>
                Renseignez ici votre identifiant de compte Google Merchant Center et l&apos;ID de votre source de données API (`API primary feed`). Ces identifiants sont conservés exclusivement côté serveur dans Firestore. Le compte de service actif à ajouter comme utilisateur dans Google Merchant Center (Accès et services) est :{" "}
                <strong style={{ color: accent }}>{merchantClientEmail || "FIREBASE_ADMIN_CLIENT_EMAIL"}</strong>.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                <div>
                  <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                    Merchant Center Account ID
                  </label>
                  <input
                    type="text"
                    value={merchantAccountId}
                    onChange={(e) => setMerchantAccountId(e.target.value)}
                    placeholder="Ex: 539123456"
                    style={{ ...inputStyle, width: "100%" }}
                  />
                </div>
                <div>
                  <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                    Product Data Source ID (API)
                  </label>
                  <input
                    type="text"
                    value={merchantProductDsId}
                    onChange={(e) => setMerchantProductDsId(e.target.value)}
                    placeholder="Ex: 10456789012"
                    style={{ ...inputStyle, width: "100%" }}
                  />
                </div>
                <div>
                  <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                    Promotion Data Source ID (optionnel)
                  </label>
                  <input
                    type="text"
                    value={merchantPromoDsId}
                    onChange={(e) => setMerchantPromoDsId(e.target.value)}
                    placeholder="Ex: 10456789099"
                    style={{ ...inputStyle, width: "100%" }}
                  />
                </div>
                <div>
                  <label className="ekko-serif" style={{ fontSize: 11, color: "rgba(240,232,216,0.5)", display: "block", marginBottom: 4 }}>
                    Email développeur (registerGcp)
                  </label>
                  <input
                    type="email"
                    value={merchantDevEmail}
                    onChange={(e) => setMerchantDevEmail(e.target.value)}
                    style={{ ...inputStyle, width: "100%" }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleSaveMerchant}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 10,
                    cursor: "pointer",
                    background: `${accent}30`,
                    border: `1px solid ${accent}`,
                    color: "#f0e8d8",
                    fontFamily: "Georgia, serif",
                    fontSize: 12,
                  }}
                >
                  Enregistrer les identifiants Merchant
                </button>
                <button
                  type="button"
                  onClick={handleRegisterGcp}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 10,
                    cursor: "pointer",
                    background: "rgba(94,166,232,0.16)",
                    border: "1px solid #5ea6e8",
                    color: "#f0e8d8",
                    fontFamily: "Georgia, serif",
                    fontSize: 12,
                  }}
                >
                  Lier le projet Google Cloud (developerRegistration:registerGcp)
                </button>
              </div>
              {gcpRegisteredAt && (
                <p className="ekko-serif" style={{ fontSize: 11.5, color: "#57c88a", margin: 0 }}>
                  ✓ Projet GCP enregistré auprès de Merchant API v1 le {new Date(gcpRegisteredAt).toLocaleString("fr-FR")}.
                </p>
              )}

              {/* Détail des 2 produits Merchant */}
              {(["porte_clef_qr", "porte_clef_nfc"] as const).map((k) => {
                const d = syncStatus?.merchantProducts?.[k];
                if (!d) return null;
                return (
                  <div
                    key={k}
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      background: "rgba(255,255,255,0.02)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      fontFamily: "Georgia, serif",
                      fontSize: 12,
                      color: "rgba(240,232,216,0.75)",
                    }}
                  >
                    <div>
                      <strong style={{ color: "#f0e8d8" }}>{d.offerId}</strong> — Statut :{" "}
                      <span style={{ color: LIFECYCLE_BADGE[d.lifecycleState]?.color }}>
                        {LIFECYCLE_BADGE[d.lifecycleState]?.label}
                      </span>{" "}
                      · Prix transmis : {formatEurFromCents(d.priceSentCents)}
                      {d.salePriceSentCents ? ` (salePrice : ${formatEurFromCents(d.salePriceSentCents)})` : ""}
                    </div>
                    {d.errorMessage && (
                      <div style={{ color: "#e07040", marginTop: 4 }}>{d.errorMessage}</div>
                    )}
                    {d.itemIssues && d.itemIssues.length > 0 && (
                      <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#e09050" }}>
                        {d.itemIssues.map((iss, idx) => (
                          <li key={idx}>
                            [{iss.severity}] {iss.code}: {iss.description}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ONGLET 4 : HISTORIQUE DES PRIX (CONFORMITÉ OMNIBUS) */}
          {tab === "history" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {history.length === 0 ? (
                <p className="ekko-serif" style={{ fontSize: 12.5, color: "rgba(240,232,216,0.5)", margin: 0 }}>
                  Aucune modification tarifaire enregistrée pour le moment (les tarifs d&apos;origine sont actifs).
                </p>
              ) : (
                history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 10,
                      background: "rgba(255,255,255,0.02)",
                      border: "1px solid rgba(255,255,255,0.06)",
                      fontFamily: "Georgia, serif",
                      fontSize: 12,
                      color: "rgba(240,232,216,0.75)",
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <span>
                      <strong style={{ color: "#f0e8d8" }}>{h.skuId}</strong> :{" "}
                      {formatEurFromCents(h.previousEffectiveCents)} →{" "}
                      <strong style={{ color: accent }}>{formatEurFromCents(h.newEffectiveCents)}</strong>{" "}
                      ({h.reason})
                    </span>
                    <span style={{ color: "rgba(240,232,216,0.4)" }}>
                      {new Date(h.changedAt).toLocaleString("fr-FR")} · {h.changedBy}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
