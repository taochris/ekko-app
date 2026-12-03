import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { getAdminFirestore } from "./firebaseAdmin";
import { SITE_URL } from "./site";
import {
  DEFAULT_SKUS,
  parseParisLocalToUtcIso,
  PricingConfigDoc,
  PromoCodeDoc,
  PublicPricingSnapshot,
  ResolvedSkuPrice,
  resolveSkuPrice,
  ScheduledSale,
  SkuId,
  SkuPricingConfig,
} from "./pricingTypes";
import {
  MerchantCredentialsConfig,
  MerchantProductSyncDetail,
  resolveMerchantServiceAccount,
  syncProductSkuToMerchant,
  syncPublicPromoToMerchant,
} from "./googleMerchant";

const SETTINGS_COLLECTION = "settings";
const PRICING_DOC_ID = "pricing_config";
const MERCHANT_SETTINGS_DOC_ID = "merchant_config";
const SYNC_STATUS_DOC_ID = "pricing_sync_status";
const HISTORY_COLLECTION = "pricing_history";
const PROMOS_COLLECTION = "promo_codes";
const SYNC_QUEUE_COLLECTION = "pricing_sync_queue";

export interface PricingHistoryEntry {
  id: string;
  skuId: SkuId;
  previousBaseCents: number;
  newBaseCents: number;
  previousEffectiveCents: number;
  newEffectiveCents: number;
  scheduledSale: ScheduledSale | null;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface SyncStatusState {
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
  merchantProducts: Record<"porte_clef_qr" | "porte_clef_nfc", MerchantProductSyncDetail | null>;
  pendingQueueCount: number;
  lastTransitionFingerprint?: string;
}

export interface SyncQueueJob {
  id: string;
  reason: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  status: "pending" | "processing" | "completed" | "failed";
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export async function getPricingConfigDoc(): Promise<PricingConfigDoc> {
  try {
    const db = getAdminFirestore();
    const ref = db.collection(SETTINGS_COLLECTION).doc(PRICING_DOC_ID);
    const snap = await ref.get();
    if (!snap.exists) {
      return {
        version: 1,
        skus: { ...DEFAULT_SKUS },
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
    }
    const raw = snap.data() as Partial<PricingConfigDoc>;
    const mergedSkus = { ...DEFAULT_SKUS };
    if (raw.skus) {
      for (const id of Object.keys(DEFAULT_SKUS) as SkuId[]) {
        const candidate = raw.skus[id];
        if (candidate && typeof candidate.basePriceCents === "number") {
          mergedSkus[id] = {
            ...DEFAULT_SKUS[id],
            ...candidate,
            id,
          };
        }
      }
    }
    return {
      version: typeof raw.version === "number" ? raw.version : 1,
      skus: mergedSkus,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
      updatedBy: raw.updatedBy,
    };
  } catch (err) {
    console.error("[pricing] lecture Firestore impossible, repli sur DEFAULT_SKUS:", err);
    return {
      version: 1,
      skus: { ...DEFAULT_SKUS },
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Calcule le prix le plus bas réellement enregistré dans `pricing_history` au cours des 30 derniers jours.
 * Ne fabrique aucun historique fictif : retourne `null` s'il n'existe pas d'enregistrement réel.
 */
export async function getRealLowest30dBySku(now = new Date()): Promise<Partial<Record<SkuId, number>>> {
  try {
    const db = getAdminFirestore();
    const cutoffIso = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();
    const snap = await db
      .collection(HISTORY_COLLECTION)
      .where("changedAt", ">=", cutoffIso)
      .get();
    const lowest: Partial<Record<SkuId, number>> = {};
    snap.docs.forEach((doc) => {
      const d = doc.data() as Partial<PricingHistoryEntry>;
      const skuId = d.skuId;
      if (!skuId) return;
      const candidates = [d.previousEffectiveCents, d.newEffectiveCents, d.previousBaseCents, d.newBaseCents].filter(
        (n): n is number => typeof n === "number" && n > 0
      );
      for (const c of candidates) {
        if (lowest[skuId] === undefined || c < lowest[skuId]!) {
          lowest[skuId] = c;
        }
      }
    });
    return lowest;
  } catch {
    return {};
  }
}

export async function getPublicPricingSnapshot(now = new Date()): Promise<PublicPricingSnapshot> {
  const [cfg, lowestMap] = await Promise.all([
    getPricingConfigDoc(),
    getRealLowest30dBySku(now),
  ]);
  const skus = {} as Record<SkuId, ResolvedSkuPrice>;
  for (const id of Object.keys(DEFAULT_SKUS) as SkuId[]) {
    const skuCfg = cfg.skus[id] ?? DEFAULT_SKUS[id];
    skus[id] = resolveSkuPrice(skuCfg, now, lowestMap[id] ?? null);
  }
  return {
    version: cfg.version,
    generatedAt: now.toISOString(),
    skus,
  };
}

export async function getStoredMerchantCredentials(): Promise<Partial<MerchantCredentialsConfig>> {
  try {
    const db = getAdminFirestore();
    const snap = await db.collection(SETTINGS_COLLECTION).doc(MERCHANT_SETTINGS_DOC_ID).get();
    return snap.exists ? (snap.data() as Partial<MerchantCredentialsConfig>) : {};
  } catch {
    return {};
  }
}

export async function saveMerchantCredentials(
  input: Partial<MerchantCredentialsConfig>,
  adminEmail: string
): Promise<void> {
  const db = getAdminFirestore();
  const ref = db.collection(SETTINGS_COLLECTION).doc(MERCHANT_SETTINGS_DOC_ID);
  const existing = await ref.get();
  const prev = existing.exists ? (existing.data() as Partial<MerchantCredentialsConfig>) : {};
  const next: Partial<MerchantCredentialsConfig> = {
    ...prev,
    ...(input.accountId !== undefined ? { accountId: String(input.accountId).trim() } : {}),
    ...(input.productDataSourceId !== undefined
      ? { productDataSourceId: String(input.productDataSourceId).trim() }
      : {}),
    ...(input.promotionDataSourceId !== undefined
      ? { promotionDataSourceId: String(input.promotionDataSourceId).trim() }
      : {}),
    ...(input.developerEmail !== undefined
      ? { developerEmail: String(input.developerEmail).trim() }
      : {}),
    ...(input.serviceAccountEmail !== undefined
      ? { serviceAccountEmail: String(input.serviceAccountEmail).trim() }
      : {}),
    ...(input.serviceAccountPrivateKey && input.serviceAccountPrivateKey.trim() !== "••••••••"
      ? { serviceAccountPrivateKey: String(input.serviceAccountPrivateKey).trim() }
      : {}),
    ...(input.gcpRegisteredAt !== undefined ? { gcpRegisteredAt: input.gcpRegisteredAt } : {}),
    ...(input.gcpRegisteredProjectId !== undefined
      ? { gcpRegisteredProjectId: input.gcpRegisteredProjectId }
      : {}),
  };
  await ref.set({ ...next, updatedAt: new Date().toISOString(), updatedBy: adminEmail });
}

export async function submitPricingUrlsToIndexNow(
  urls: string[] = [`${SITE_URL}/produit`, `${SITE_URL}/numerique`, SITE_URL]
): Promise<SyncStatusState["indexNow"]> {
  const nowIso = new Date().toISOString();
  const keyFilename = "78e3afa0554b44168244144ff888fb2d.txt";
  const keyPath = path.join(process.cwd(), "public", keyFilename);
  let key = "78e3afa0554b44168244144ff888fb2d";
  try {
    if (fs.existsSync(keyPath)) {
      key = fs.readFileSync(keyPath, "utf8").trim() || key;
    }
  } catch {
    // fallback constant key
  }

  // Filtrage strict : uniquement les URLs publiques commerciales sur www.vosekko.com
  const safeUrls = Array.from(new Set(urls)).filter((u) => {
    try {
      const parsed = new URL(u);
      return (
        parsed.hostname === "www.vosekko.com" &&
        ["/", "/produit", "/numerique", "/faq", "/cgv"].includes(parsed.pathname)
      );
    } catch {
      return false;
    }
  });

  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: "www.vosekko.com",
        key,
        keyLocation: `${SITE_URL}/${keyFilename}`,
        urlList: safeUrls,
      }),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      return {
        status: "error",
        httpStatus: res.status,
        submittedUrls: safeUrls,
        errorMessage: `HTTP ${res.status}: ${text.slice(0, 180)}`,
        syncedAt: nowIso,
      };
    }
    return {
      status: "ok",
      httpStatus: res.status,
      submittedUrls: safeUrls,
      syncedAt: nowIso,
    };
  } catch (err) {
    return {
      status: "error",
      httpStatus: 0,
      submittedUrls: safeUrls,
      errorMessage: (err as Error).message,
      syncedAt: nowIso,
    };
  }
}

export function revalidateCommercialPages(): string {
  const nowIso = new Date().toISOString();
  try {
    revalidatePath("/produit", "layout");
    revalidatePath("/produit", "page");
    revalidatePath("/numerique", "page");
    revalidatePath("/", "page");
  } catch (err) {
    console.warn("[pricing] revalidatePath hors contexte requête:", (err as Error).message);
  }
  return nowIso;
}

/**
 * Acquiert un verrou distribué Firestore (`settings/pricing_sync_lock`) pendant 45 secondes
 * pour empêcher les exécutions concurrentes (admin + cron simultanés).
 */
async function acquireSyncLock(holder: string, ttlMs = 45_000): Promise<boolean> {
  const db = getAdminFirestore();
  const lockRef = db.collection(SETTINGS_COLLECTION).doc("pricing_sync_lock");
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(lockRef);
      const now = Date.now();
      if (snap.exists) {
        const d = snap.data() ?? {};
        const expiresAtMs = typeof d.expiresAtMs === "number" ? d.expiresAtMs : 0;
        if (expiresAtMs > now) {
          return false;
        }
      }
      tx.set(lockRef, {
        holder,
        acquiredAt: new Date(now).toISOString(),
        expiresAtMs: now + ttlMs,
      });
      return true;
    });
  } catch {
    return false;
  }
}

async function releaseSyncLock(holder: string): Promise<void> {
  try {
    const db = getAdminFirestore();
    const lockRef = db.collection(SETTINGS_COLLECTION).doc("pricing_sync_lock");
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(lockRef);
      if (snap.exists && snap.data()?.holder === holder) {
        tx.delete(lockRef);
      }
    });
  } catch {
    // ignore
  }
}

export async function enqueueSyncRetryJob(reason: string, errorMsg: string): Promise<void> {
  try {
    const db = getAdminFirestore();
    const now = new Date();
    const nextAttempt = new Date(now.getTime() + 60_000).toISOString();
    const ref = db.collection(SYNC_QUEUE_COLLECTION).doc();
    const job: SyncQueueJob = {
      id: ref.id,
      reason,
      attempts: 1,
      maxAttempts: 5,
      nextAttemptAt: nextAttempt,
      status: "pending",
      lastError: errorMsg.slice(0, 400),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await ref.set(job);
  } catch (err) {
    console.error("[pricing] impossible d'enfiler le job de retry:", err);
  }
}

/**
 * Exécute la synchronisation complète :
 * 1. Invalidation du cache Next.js (/produit, /numerique, /)
 * 2. Synchronisation Google Merchant API v1 (porte_clef_qr + porte_clef_nfc)
 * 3. Soumission IndexNow des pages publiques commerciales
 * 4. Enregistrement du statut dans `settings/pricing_sync_status` et mise en file d'attente si erreur
 */
export async function runFullCommercialSync(
  trigger: string,
  options?: { skipIndexNow?: boolean; transitionFingerprint?: string }
): Promise<SyncStatusState> {
  const holder = `${trigger}_${crypto.randomUUID().slice(0, 8)}`;
  const locked = await acquireSyncLock(holder);
  const db = getAdminFirestore();
  const statusRef = db.collection(SETTINGS_COLLECTION).doc(SYNC_STATUS_DOC_ID);

  if (!locked) {
    const existing = await statusRef.get();
    if (existing.exists) return existing.data() as SyncStatusState;
  }

  try {
    const cacheRevalidatedAt = revalidateCommercialPages();
    const [cfg, storedCreds] = await Promise.all([
      getPricingConfigDoc(),
      getStoredMerchantCredentials(),
    ]);

    const [qrDetail, nfcDetail, indexNowRes] = await Promise.all([
      syncProductSkuToMerchant(cfg.skus.porte_clef_qr, storedCreds),
      syncProductSkuToMerchant(cfg.skus.porte_clef_nfc, storedCreds),
      options?.skipIndexNow
        ? Promise.resolve<SyncStatusState["indexNow"]>({
            status: "idle",
            httpStatus: 0,
            submittedUrls: [],
            syncedAt: null,
          })
        : submitPricingUrlsToIndexNow([`${SITE_URL}/produit`, `${SITE_URL}/numerique`]),
    ]);

    const merchantCreds = resolveMerchantServiceAccount(storedCreds);
    const hasHardError =
      (merchantCreds.configured &&
        (qrDetail.lifecycleState === "error" || nfcDetail.lifecycleState === "error")) ||
      indexNowRes.status === "error";

    if (hasHardError) {
      const errSummary = [
        qrDetail.errorMessage,
        nfcDetail.errorMessage,
        indexNowRes.errorMessage,
      ]
        .filter(Boolean)
        .join(" | ");
      await enqueueSyncRetryJob(trigger, errSummary || "Erreur de synchronisation");
    }

    const pendingSnap = await db
      .collection(SYNC_QUEUE_COLLECTION)
      .where("status", "==", "pending")
      .get()
      .catch(() => null);

    const prevSnap = await statusRef.get().catch(() => null);
    const prevData = prevSnap && prevSnap.exists ? (prevSnap.data() as Partial<SyncStatusState>) : {};

    const state: SyncStatusState = {
      lastSyncAt: new Date().toISOString(),
      lastTrigger: trigger,
      cacheRevalidatedAt,
      indexNow: options?.skipIndexNow && prevData.indexNow ? prevData.indexNow : indexNowRes,
      merchantProducts: {
        porte_clef_qr: qrDetail,
        porte_clef_nfc: nfcDetail,
      },
      pendingQueueCount: pendingSnap ? pendingSnap.size : 0,
      lastTransitionFingerprint:
        options?.transitionFingerprint ?? prevData.lastTransitionFingerprint,
    };

    await statusRef.set(state);
    return state;
  } finally {
    if (locked) await releaseSyncLock(holder);
  }
}

/**
 * Mise à jour transactionnelle d'un SKU (prix de base et/ou promotion programmée) :
 * - Vérifie les bornes et la cohérence
 * - Incrémente `version` dans `settings/pricing_config`
 * - Enregistre une entrée immuable dans `pricing_history` uniquement lorsqu'un changement réel a lieu
 * - Déclenche immédiatement la synchronisation (Cache + Merchant API v1 + IndexNow)
 */
export async function updateSkuPricingTransaction(params: {
  skuId: SkuId;
  basePriceCents: number;
  scheduledSale: ScheduledSale | null;
  adminEmail: string;
}): Promise<{ config: PricingConfigDoc; syncStatus: SyncStatusState }> {
  const { skuId, basePriceCents, scheduledSale, adminEmail } = params;
  if (!DEFAULT_SKUS[skuId]) {
    throw new Error(`SKU inconnu: ${skuId}`);
  }
  const cleanBase = Math.round(Number(basePriceCents));
  if (!Number.isFinite(cleanBase) || cleanBase < 100 || cleanBase > 500_000) {
    throw new Error("Le prix de base doit être compris entre 1,00 € et 5 000,00 €.");
  }

  let cleanSale: ScheduledSale | null = null;
  if (scheduledSale && scheduledSale.enabled) {
    const val = Number(scheduledSale.value);
    let startIso = "";
    let endIso = "";
    try {
      startIso = parseParisLocalToUtcIso(scheduledSale.startsAt);
      endIso = parseParisLocalToUtcIso(scheduledSale.endsAt);
    } catch {
      throw new Error("Les dates de début et de fin de la promotion sont invalides.");
    }
    const startMs = Date.parse(startIso);
    const endMs = Date.parse(endIso);
    if (!Number.isFinite(val) || val <= 0) {
      throw new Error("La valeur de la remise programmée doit être supérieure à 0.");
    }
    if (scheduledSale.type === "percent" && val > 90) {
      throw new Error("La remise en pourcentage ne peut pas dépasser 90 %.");
    }
    if (scheduledSale.type === "amount" && val >= cleanBase) {
      throw new Error("La remise en euros doit être inférieure au prix de base.");
    }
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      throw new Error("Les dates de début et de fin de la promotion sont invalides.");
    }
    cleanSale = {
      enabled: true,
      type: scheduledSale.type === "percent" ? "percent" : "amount",
      value: Math.round(val),
      startsAt: startIso,
      endsAt: endIso,
      label: scheduledSale.label ? String(scheduledSale.label).trim().slice(0, 60) : undefined,
    };
  }

  const db = getAdminFirestore();
  const docRef = db.collection(SETTINGS_COLLECTION).doc(PRICING_DOC_ID);
  const now = new Date();
  const nowIso = now.toISOString();

  const updatedConfig = await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const current: PricingConfigDoc = snap.exists
      ? (snap.data() as PricingConfigDoc)
      : {
          version: 1,
          skus: { ...DEFAULT_SKUS },
          updatedAt: nowIso,
        };

    const prevSku: SkuPricingConfig = current.skus?.[skuId] ?? DEFAULT_SKUS[skuId];
    const prevResolved = resolveSkuPrice(prevSku, now);
    const nextSku: SkuPricingConfig = {
      ...DEFAULT_SKUS[skuId],
      ...prevSku,
      id: skuId,
      basePriceCents: cleanBase,
      scheduledSale: cleanSale,
      updatedAt: nowIso,
    };
    const nextResolved = resolveSkuPrice(nextSku, now);

    const nextConfig: PricingConfigDoc = {
      version: (typeof current.version === "number" ? current.version : 1) + 1,
      skus: {
        ...DEFAULT_SKUS,
        ...(current.skus ?? {}),
        [skuId]: nextSku,
      },
      updatedAt: nowIso,
      updatedBy: adminEmail,
    };

    tx.set(docRef, nextConfig);

    const histRef = db.collection(HISTORY_COLLECTION).doc();
    const entry: PricingHistoryEntry = {
      id: histRef.id,
      skuId,
      previousBaseCents: prevSku.basePriceCents,
      newBaseCents: nextSku.basePriceCents,
      previousEffectiveCents: prevResolved.effectivePriceCents,
      newEffectiveCents: nextResolved.effectivePriceCents,
      scheduledSale: cleanSale,
      reason: cleanSale ? "Mise à jour tarif / promotion programmée" : "Mise à jour tarif",
      changedBy: adminEmail,
      changedAt: nowIso,
    };
    tx.set(histRef, entry);

    return nextConfig;
  });

  const syncStatus = await runFullCommercialSync(`admin_update:${skuId}`);
  return { config: updatedConfig, syncStatus };
}

export async function listPricingHistory(limit = 40): Promise<PricingHistoryEntry[]> {
  try {
    const db = getAdminFirestore();
    const snap = await db
      .collection(HISTORY_COLLECTION)
      .orderBy("changedAt", "desc")
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as PricingHistoryEntry);
  } catch {
    return [];
  }
}

export async function listPromoCodes(): Promise<PromoCodeDoc[]> {
  try {
    const db = getAdminFirestore();
    const snap = await db.collection(PROMOS_COLLECTION).get();
    return snap.docs
      .map((d) => d.data() as PromoCodeDoc)
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  } catch {
    return [];
  }
}

export function normalizePromoCode(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export async function upsertPromoCode(
  input: {
    code?: string;
    generateSingleUse?: boolean;
    kind: "public" | "single_use";
    discountType: "amount" | "percent";
    value: number;
    appliesTo: Array<"porteClef" | "numerique">;
    minAmountCents?: number;
    startsAt: string;
    endsAt: string;
    maxRedemptions?: number | null;
    syncToMerchantPromotions?: boolean;
    longTitle?: string;
  },
  adminEmail: string
): Promise<PromoCodeDoc> {
  const kind = input.kind === "single_use" ? "single_use" : "public";
  const code = input.generateSingleUse
    ? `EKKO-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
    : normalizePromoCode(input.code ?? "");
  if (!code || code.length < 3) {
    throw new Error("Le code promotionnel doit comporter au moins 3 caractères alphanumériques.");
  }

  const val = Math.round(Number(input.value));
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error("La valeur de réduction du code doit être supérieure à 0.");
  }
  if (input.discountType === "percent" && val > 90) {
    throw new Error("Un code en pourcentage ne peut pas dépasser 90 %.");
  }

  let startIso = "";
  let endIso = "";
  try {
    startIso = parseParisLocalToUtcIso(input.startsAt);
    endIso = parseParisLocalToUtcIso(input.endsAt);
  } catch {
    throw new Error("Les dates de validité du code promotionnel sont invalides.");
  }
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error("Les dates de validité du code promotionnel sont invalides.");
  }

  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const existing = await ref.get();
  const prev = existing.exists ? (existing.data() as PromoCodeDoc) : null;
  const nowIso = new Date().toISOString();

  const docData: PromoCodeDoc = {
    code,
    kind,
    discountType: input.discountType === "percent" ? "percent" : "amount",
    value: val,
    appliesTo:
      Array.isArray(input.appliesTo) && input.appliesTo.length > 0
        ? input.appliesTo
        : ["porteClef", "numerique"],
    minAmountCents: Math.max(0, Math.round(Number(input.minAmountCents ?? 0))),
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(endMs).toISOString(),
    maxRedemptions:
      kind === "single_use"
        ? 1
        : input.maxRedemptions && Number(input.maxRedemptions) > 0
          ? Math.round(Number(input.maxRedemptions))
          : null,
    redeemedCount: prev?.redeemedCount ?? 0,
    active: true,
    syncToMerchantPromotions: kind === "public" && Boolean(input.syncToMerchantPromotions),
    longTitle: input.longTitle ? String(input.longTitle).trim().slice(0, 60) : undefined,
    createdAt: prev?.createdAt ?? nowIso,
    updatedAt: nowIso,
    merchantPromotionId: prev?.merchantPromotionId,
    merchantStatus: prev?.merchantStatus ?? "not_synced",
    merchantStatusMessage: prev?.merchantStatusMessage,
  };

  if (docData.syncToMerchantPromotions) {
    const storedCreds = await getStoredMerchantCredentials();
    const res = await syncPublicPromoToMerchant(docData, storedCreds);
    docData.merchantPromotionId = res.promotionId;
    docData.merchantStatus = res.status;
    docData.merchantStatusMessage = res.message;
  }

  await ref.set(docData);
  return docData;
}

export async function togglePromoCodeActive(codeRaw: string, active: boolean): Promise<void> {
  const code = normalizePromoCode(codeRaw);
  if (!code) return;
  const db = getAdminFirestore();
  await db
    .collection(PROMOS_COLLECTION)
    .doc(code)
    .update({ active: Boolean(active), updatedAt: new Date().toISOString() });
}

export interface PromoValidationResult {
  valid: boolean;
  code: string;
  discountCents: number;
  finalAmountCents: number;
  label?: string;
  error?: string;
}

function countActiveReservations(
  reservations: PromoCodeDoc["reservations"] | undefined,
  nowMs: number,
  excludeCapsuleId?: string
): number {
  if (!reservations) return 0;
  let count = 0;
  for (const [capId, r] of Object.entries(reservations)) {
    if (excludeCapsuleId && capId === excludeCapsuleId) continue;
    if (r && r.status === "reserved" && Date.parse(r.expiresAt) > nowMs) {
      count++;
    }
  }
  return count;
}

export async function validatePromoCodeForOrder(params: {
  codeRaw: string;
  productType: "porteClef" | "numerique";
  subtotalCents: number;
  now?: Date;
}): Promise<PromoValidationResult> {
  const code = normalizePromoCode(params.codeRaw);
  const subtotal = Math.max(0, Math.round(params.subtotalCents));
  if (!code) {
    return { valid: false, code: "", discountCents: 0, finalAmountCents: subtotal, error: "Code vide." };
  }
  const db = getAdminFirestore();
  const snap = await db.collection(PROMOS_COLLECTION).doc(code).get();
  if (!snap.exists) {
    return { valid: false, code, discountCents: 0, finalAmountCents: subtotal, error: "Code promotionnel introuvable." };
  }
  const promo = snap.data() as PromoCodeDoc;
  const nowMs = (params.now ?? new Date()).getTime();
  if (!promo.active) {
    return { valid: false, code, discountCents: 0, finalAmountCents: subtotal, error: "Ce code promotionnel est désactivé." };
  }
  if (!promo.appliesTo.includes(params.productType)) {
    return {
      valid: false,
      code,
      discountCents: 0,
      finalAmountCents: subtotal,
      error: "Ce code ne s'applique pas à ce produit.",
    };
  }
  if (nowMs < Date.parse(promo.startsAt)) {
    return { valid: false, code, discountCents: 0, finalAmountCents: subtotal, error: "Ce code promotionnel n'est pas encore actif." };
  }
  if (nowMs > Date.parse(promo.endsAt)) {
    return { valid: false, code, discountCents: 0, finalAmountCents: subtotal, error: "Ce code promotionnel a expiré." };
  }
  const activeHeld = countActiveReservations(promo.reservations, nowMs);
  if (promo.maxRedemptions !== null && (promo.redeemedCount ?? 0) + activeHeld >= promo.maxRedemptions) {
    const onlyReserved = (promo.redeemedCount ?? 0) < promo.maxRedemptions;
    return {
      valid: false,
      code,
      discountCents: 0,
      finalAmountCents: subtotal,
      error: onlyReserved
        ? "Ce coupon est actuellement réservé par un paiement en cours. Réessayez dans quelques minutes s'il est abandonné."
        : promo.kind === "single_use"
          ? "Ce coupon unique a déjà été utilisé."
          : "Ce code a atteint sa limite d'utilisation.",
    };
  }
  if (promo.minAmountCents > 0 && subtotal < promo.minAmountCents) {
    return {
      valid: false,
      code,
      discountCents: 0,
      finalAmountCents: subtotal,
      error: `Montant minimum requis : ${(promo.minAmountCents / 100).toFixed(2).replace(".", ",")} €.`,
    };
  }

  const rawDiscount =
    promo.discountType === "percent"
      ? Math.round((subtotal * promo.value) / 100)
      : Math.round(promo.value);
  // Stripe impose un minimum de 0,50 € (50 cts) par paiement carte
  const maxAllowedDiscount = Math.max(0, subtotal - 50);
  const discountCents = Math.min(rawDiscount, maxAllowedDiscount);
  const finalAmountCents = subtotal - discountCents;
  const label =
    promo.discountType === "percent"
      ? `-${promo.value} % (${code})`
      : `-${(discountCents / 100).toFixed(2).replace(".", ",")} € (${code})`;

  return {
    valid: true,
    code,
    discountCents,
    finalAmountCents,
    label,
  };
}

/**
 * ÉTAPE 1 — Réservation temporaire atomique (`runTransaction`) lors de la création de la session Stripe Checkout :
 * - Ne consomme PAS définitivement le coupon si le client abandonne la page Stripe
 * - Empêche un second client simultané d'utiliser le même coupon unique pendant la fenêtre de paiement (35 min)
 * - Nettoie automatiquement les réservations expirées
 */
export async function reservePromoCodeTransaction(params: {
  codeRaw: string;
  productType: "porteClef" | "numerique";
  subtotalCents: number;
  capsuleId: string;
  customerEmail?: string;
  holdDurationMs?: number;
  now?: Date;
}): Promise<PromoValidationResult> {
  const code = normalizePromoCode(params.codeRaw);
  const subtotal = Math.max(0, Math.round(params.subtotalCents));
  if (!code) {
    return { valid: false, code: "", discountCents: 0, finalAmountCents: subtotal };
  }
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const holdMs = params.holdDurationMs ?? 35 * 60 * 1000; // 35 minutes (session Stripe = 30 min)

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error("Code promotionnel introuvable.");
    }
    const promo = snap.data() as PromoCodeDoc;
    const nowMs = (params.now ?? new Date()).getTime();
    if (!promo.active) throw new Error("Ce code promotionnel est désactivé.");
    if (!promo.appliesTo.includes(params.productType)) {
      throw new Error("Ce code ne s'applique pas à ce produit.");
    }
    if (nowMs < Date.parse(promo.startsAt)) throw new Error("Ce code promotionnel n'est pas encore actif.");
    if (nowMs > Date.parse(promo.endsAt)) throw new Error("Ce code promotionnel a expiré.");

    const existingReservations = { ...(promo.reservations ?? {}) };
    // Libérer à la volée toute réservation dont l'échéance est dépassée
    for (const [capId, r] of Object.entries(existingReservations)) {
      if (r && r.status === "reserved" && Date.parse(r.expiresAt) <= nowMs) {
        existingReservations[capId] = {
          ...r,
          status: "released",
          updatedAt: new Date(nowMs).toISOString(),
        };
      }
    }

    const activeHeld = countActiveReservations(existingReservations, nowMs, params.capsuleId);
    if (promo.maxRedemptions !== null && (promo.redeemedCount ?? 0) + activeHeld >= promo.maxRedemptions) {
      throw new Error(
        (promo.redeemedCount ?? 0) < promo.maxRedemptions
          ? "Ce coupon est actuellement réservé par un paiement en cours."
          : promo.kind === "single_use"
            ? "Ce coupon unique a déjà été utilisé."
            : "Ce code a atteint sa limite d'utilisation."
      );
    }
    if (promo.minAmountCents > 0 && subtotal < promo.minAmountCents) {
      throw new Error(`Montant minimum non atteint pour le code ${code}.`);
    }

    const rawDiscount =
      promo.discountType === "percent"
        ? Math.round((subtotal * promo.value) / 100)
        : Math.round(promo.value);
    const discountCents = Math.min(rawDiscount, Math.max(0, subtotal - 50));
    const finalAmountCents = subtotal - discountCents;
    const nowIso = new Date(nowMs).toISOString();

    existingReservations[params.capsuleId] = {
      capsuleId: params.capsuleId,
      customerEmail: params.customerEmail ?? "",
      reservedAt: nowIso,
      expiresAt: new Date(nowMs + holdMs).toISOString(),
      status: "reserved",
      updatedAt: nowIso,
    };

    tx.update(ref, {
      reservations: existingReservations,
      updatedAt: nowIso,
    });

    return {
      valid: true,
      code,
      discountCents,
      finalAmountCents,
      label:
        promo.discountType === "percent"
          ? `-${promo.value} % (${code})`
          : `-${(discountCents / 100).toFixed(2).replace(".", ",")} € (${code})`,
    };
  });
}

/**
 * ÉTAPE 2 — Consommation définitive et idempotente après confirmation du paiement (webhook `checkout.session.completed` ou `claim`).
 * Si le webhook est reçu 2 ou 3 fois pour la même `capsuleId`, `redeemedCount` n'est incrémenté qu'une seule fois.
 */
export async function finalizePromoRedemptionTransaction(params: {
  codeRaw?: string | null;
  capsuleId: string;
  sessionId?: string;
  customerEmail?: string;
}): Promise<{ finalized: boolean; alreadyConsumed: boolean }> {
  const code = normalizePromoCode(params.codeRaw ?? "");
  if (!code || !params.capsuleId) return { finalized: false, alreadyConsumed: false };
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { finalized: false, alreadyConsumed: false };
    const promo = snap.data() as PromoCodeDoc;
    const reservations = { ...(promo.reservations ?? {}) };
    const existing = reservations[params.capsuleId];

    // Idempotence stricte : déjà consommé pour cette capsule
    if (existing && existing.status === "consumed") {
      return { finalized: true, alreadyConsumed: true };
    }

    const nowIso = new Date().toISOString();
    reservations[params.capsuleId] = {
      capsuleId: params.capsuleId,
      sessionId: params.sessionId ?? existing?.sessionId,
      customerEmail: params.customerEmail ?? existing?.customerEmail ?? "",
      reservedAt: existing?.reservedAt ?? nowIso,
      expiresAt: existing?.expiresAt ?? nowIso,
      status: "consumed",
      updatedAt: nowIso,
    };

    const nextRedeemed = (promo.redeemedCount ?? 0) + 1;
    const reachedMax = promo.maxRedemptions !== null && nextRedeemed >= promo.maxRedemptions;

    tx.update(ref, {
      redeemedCount: nextRedeemed,
      reservations,
      ...(promo.kind === "single_use" || reachedMax ? { active: false } : {}),
      lastRedeemedCapsuleId: params.capsuleId,
      lastRedeemedEmail: params.customerEmail ?? "",
      updatedAt: nowIso,
    });

    return { finalized: true, alreadyConsumed: false };
  });
}

/**
 * ÉTAPE 3 — Libération immédiate d'une réservation en cas d'abandon, d'annulation ou d'expiration de la session Stripe (`checkout.session.expired`).
 * Ne libère jamais une réservation déjà `consumed`.
 */
export async function releasePromoReservationTransaction(params: {
  codeRaw?: string | null;
  capsuleId: string;
}): Promise<{ released: boolean }> {
  const code = normalizePromoCode(params.codeRaw ?? "");
  if (!code || !params.capsuleId) return { released: false };
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { released: false };
    const promo = snap.data() as PromoCodeDoc;
    const reservations = { ...(promo.reservations ?? {}) };
    const existing = reservations[params.capsuleId];
    if (!existing || existing.status !== "reserved") {
      return { released: false };
    }
    const nowIso = new Date().toISOString();
    reservations[params.capsuleId] = {
      ...existing,
      status: "released",
      updatedAt: nowIso,
    };
    tx.update(ref, {
      reservations,
      updatedAt: nowIso,
    });
    return { released: true };
  });
}

/**
 * Calcule une empreinte de l'état actif/inactif des promotions programmées.
 * Utilisé par le cron automatique et par les requêtes publiques pour déclencher automatiquement
 * l'invalidation du cache, Merchant API et IndexNow exactement au franchissement de `startsAt` ou `endsAt`,
 * même sans connexion de l'administrateur.
 */
export function computeSaleStateFingerprint(snapshot: PublicPricingSnapshot): string {
  return (Object.keys(snapshot.skus) as SkuId[])
    .sort()
    .map((id) => {
      const s = snapshot.skus[id];
      return `${id}:${s.basePriceCents}:${s.effectivePriceCents}:${s.saleState}`;
    })
    .join("|");
}

export function parseSaleStateFingerprint(
  fp: string
): Partial<Record<SkuId, { baseCents: number; effectiveCents: number; saleState: string }>> {
  const map: Partial<Record<SkuId, { baseCents: number; effectiveCents: number; saleState: string }>> = {};
  if (!fp) return map;
  for (const part of fp.split("|")) {
    const [id, baseStr, effStr, state] = part.split(":");
    if (id && baseStr && effStr && state) {
      map[id as SkuId] = {
        baseCents: Number(baseStr),
        effectiveCents: Number(effStr),
        saleState: state,
      };
    }
  }
  return map;
}

export async function processDueScheduledTransitionsAndQueue(now = new Date()): Promise<{
  transitionDetected: boolean;
  retriedJobs: number;
  syncStatus: SyncStatusState | null;
}> {
  const db = getAdminFirestore();
  const [cfg, snapshot, statusSnap, queueSnap] = await Promise.all([
    getPricingConfigDoc(),
    getPublicPricingSnapshot(now),
    db.collection(SETTINGS_COLLECTION).doc(SYNC_STATUS_DOC_ID).get(),
    db.collection(SYNC_QUEUE_COLLECTION).where("status", "==", "pending").get(),
  ]);

  const currentFp = computeSaleStateFingerprint(snapshot);
  const prevStatus = statusSnap.exists ? (statusSnap.data() as SyncStatusState) : null;
  const prevFp = prevStatus?.lastTransitionFingerprint ?? "";
  const transitionDetected = Boolean(prevFp && prevFp !== currentFp);

  const nowIso = now.toISOString();
  const dueJobs = queueSnap.docs
    .map((d) => d.data() as SyncQueueJob)
    .filter((j) => j.nextAttemptAt <= nowIso && j.attempts < j.maxAttempts);

  if (!transitionDetected && dueJobs.length === 0 && prevFp) {
    return { transitionDetected: false, retriedJobs: 0, syncStatus: prevStatus };
  }

  // Si une promotion programmée vient de démarrer ou de se terminer automatiquement,
  // enregistrer l'entrée correspondante dans `pricing_history` pour la conformité Omnibus
  if (transitionDetected) {
    const prevMap = parseSaleStateFingerprint(prevFp);
    for (const skuId of Object.keys(snapshot.skus) as SkuId[]) {
      const cur = snapshot.skus[skuId];
      const prev = prevMap[skuId];
      if (prev && (prev.effectiveCents !== cur.effectivePriceCents || prev.saleState !== cur.saleState)) {
        const histRef = db.collection(HISTORY_COLLECTION).doc();
        const reason =
          cur.saleState === "active"
            ? "Début automatique de promotion programmée"
            : cur.saleState === "expired"
              ? "Fin automatique de promotion programmée"
              : "Transition automatique de tarif";
        const entry: PricingHistoryEntry = {
          id: histRef.id,
          skuId,
          previousBaseCents: prev.baseCents,
          newBaseCents: cur.basePriceCents,
          previousEffectiveCents: prev.effectiveCents,
          newEffectiveCents: cur.effectivePriceCents,
          scheduledSale: cfg.skus[skuId]?.scheduledSale ?? null,
          reason,
          changedBy: "system:scheduler",
          changedAt: nowIso,
        };
        await histRef.set(entry).catch((e) => console.error("[pricing] history transition write:", e));
      }
    }
  }

  const trigger = transitionDetected
    ? "scheduled_sale_transition"
    : dueJobs.length > 0
      ? "retry_queue"
      : "initial_fingerprint";

  const syncStatus = await runFullCommercialSync(trigger, {
    skipIndexNow: !transitionDetected && dueJobs.length === 0,
    transitionFingerprint: currentFp,
  });

  for (const job of dueJobs) {
    const jobRef = db.collection(SYNC_QUEUE_COLLECTION).doc(job.id);
    const qrErr = syncStatus.merchantProducts.porte_clef_qr?.lifecycleState === "error";
    const nfcErr = syncStatus.merchantProducts.porte_clef_nfc?.lifecycleState === "error";
    const idxErr = syncStatus.indexNow.status === "error";
    if (!qrErr && !nfcErr && !idxErr) {
      await jobRef.update({ status: "completed", updatedAt: new Date().toISOString() });
    } else {
      const nextAttempts = job.attempts + 1;
      const delayMs = Math.min(3600_000, 60_000 * Math.pow(2, nextAttempts - 1));
      await jobRef.update({
        attempts: nextAttempts,
        status: nextAttempts >= job.maxAttempts ? "failed" : "pending",
        nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  return {
    transitionDetected,
    retriedJobs: dueJobs.length,
    syncStatus,
  };
}
