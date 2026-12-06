import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import Stripe from "stripe";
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
const PROMO_ACTIVE_RESERVATIONS_COLLECTION = "promo_active_reservations";
const SYNC_QUEUE_COLLECTION = "pricing_sync_queue";

export interface ActivePromoReservationDoc {
  capsuleId: string;
  code: string;
  sessionId?: string;
  customerEmail?: string;
  reservedAt: string;
  expiresAt: string;
  nextCheckAt: string; // ISO : utilisé pour trier par prochaine date de vérification (.orderBy("nextCheckAt", "asc"))
  updatedAt: string;
}

// Renouvellement automatique du catalogue Google Merchant API v1 avant l'expiration des 30 jours (seuil fixé à 24 jours)
const MERCHANT_CATALOG_RENEWAL_MS = 24 * 24 * 3600 * 1000;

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
  lockDeferred?: boolean;
  executed?: boolean;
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

// Cache mémoire court (15 secondes) pour limiter les lectures Firestore sur les pages publiques tout en étant invalidé immédiatement lors d'un changement admin
let serverPricingCache: {
  cfg: PricingConfigDoc;
  history: PricingHistoryEntry[];
  expiresAtMs: number;
} | null = null;

// Limite l'exécution de la réconciliation complète (`processDueScheduledTransitionsAndQueue`) lors des lectures publiques
// à au plus 1 fois toutes les 60 secondes par instance, sauf lorsqu'une transition d'état de promotion est détectée à la seconde près.
let lastBackgroundCheckAtMs = 0;
let lastObservedFingerprint = "";

export function invalidateServerPricingMemoryCache(): void {
  serverPricingCache = null;
  lastBackgroundCheckAtMs = 0;
}

/**
 * Lit la configuration tarifaire dans Firestore.
 * Si `strict === true` (utilisé au moment du paiement Stripe Checkout), toute panne Firestore lève une erreur explicite
 * au lieu de revenir silencieusement aux tarifs par défaut.
 */
export async function getPricingConfigDoc(options?: { strict?: boolean; bypassCache?: boolean }): Promise<PricingConfigDoc> {
  if (!options?.bypassCache && serverPricingCache && serverPricingCache.expiresAtMs > Date.now()) {
    return serverPricingCache.cfg;
  }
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
    if (options?.strict) {
      throw new Error(`Lecture Firestore pricing_config impossible: ${(err as Error).message}`);
    }
    console.error("[pricing] lecture Firestore impossible, repli affichage sur DEFAULT_SKUS:", err);
    return {
      version: 1,
      skus: { ...DEFAULT_SKUS },
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Calcule le prix de référence Omnibus (article L.112-1-1 du Code de la consommation) :
 * le prix le plus bas réellement pratiqué au cours des 30 jours PRÉCÉDANT le début de la promotion en cours (`saleStartsAt`),
 * c'est-à-dire sur la fenêtre `[windowStartMs, anchorMs[` :
 * 1. Tient compte du tarif réellement en vigueur au tout début de la fenêtre (`windowStartMs`), même si sa dernière modification remonte à plus de 30 ou 60 jours.
 * 2. Intègre toutes les variations tarifaires intervenues dans `[windowStartMs, anchorMs[`.
 * 3. N'intègre AUCUNE entrée postérieure à `anchorMs` (exclut strictement le nouveau prix promotionnel et toute modification ultérieure).
 * 4. Ne fabrique aucun historique fictif : retourne `null` s'il n'existe aucun historique réel antérieur ou dans la fenêtre.
 */
export function computePrior30dReferencePrice(
  sku: SkuPricingConfig,
  historyEntries: PricingHistoryEntry[],
  now = new Date()
): number | null {
  const sale = sku.scheduledSale;
  const anchorMs =
    sale && sale.enabled && sale.startsAt && !Number.isNaN(Date.parse(sale.startsAt))
      ? Math.min(now.getTime(), Date.parse(sale.startsAt))
      : now.getTime();
  const windowStartMs = anchorMs - 30 * 24 * 3600 * 1000;

  const skuHistory = historyEntries
    .filter((h) => h.skuId === sku.id && !Number.isNaN(Date.parse(h.changedAt)))
    .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt));

  if (skuHistory.length === 0) return null;

  const candidates: number[] = [];

  // 1. Déterminer le tarif réellement en vigueur à l'instant `windowStartMs` :
  // - S'il existe une ou plusieurs modifications à ou avant `windowStartMs` (même il y a > 60 jours),
  //   le tarif en vigueur à `windowStartMs` est le `newEffectiveCents` de la dernière modification <= `windowStartMs`.
  // - Sinon, si la première modification enregistrée se situe dans `[windowStartMs, anchorMs]`,
  //   le tarif qui était pratiqué depuis le début de la fenêtre jusqu'à cette modification est son `previousEffectiveCents`.
  const beforeWindow = skuHistory.filter((h) => Date.parse(h.changedAt) <= windowStartMs);
  if (beforeWindow.length > 0) {
    const latestBefore = beforeWindow[beforeWindow.length - 1];
    if (typeof latestBefore.newEffectiveCents === "number" && latestBefore.newEffectiveCents > 0) {
      candidates.push(latestBefore.newEffectiveCents);
    }
  } else {
    const firstUpToAnchor = skuHistory.find((h) => Date.parse(h.changedAt) <= anchorMs);
    if (
      firstUpToAnchor &&
      typeof firstUpToAnchor.previousEffectiveCents === "number" &&
      firstUpToAnchor.previousEffectiveCents > 0
    ) {
      candidates.push(firstUpToAnchor.previousEffectiveCents);
    }
  }

  // 2. Parcourir uniquement les événements strictement antérieurs au début de la promotion (`tMs < anchorMs`)
  // et situés dans la fenêtre des 30 jours (`tMs > windowStartMs`).
  // Toute entrée postérieure (`tMs > anchorMs`) est strictement ignorée.
  for (const h of skuHistory) {
    const tMs = Date.parse(h.changedAt);
    if (tMs > windowStartMs && tMs < anchorMs) {
      if (typeof h.previousEffectiveCents === "number" && h.previousEffectiveCents > 0) {
        candidates.push(h.previousEffectiveCents);
      }
      if (typeof h.newEffectiveCents === "number" && h.newEffectiveCents > 0) {
        candidates.push(h.newEffectiveCents);
      }
    } else if (tMs === anchorMs) {
      // Si l'entrée d'historique porte exactement l'horodatage `anchorMs` (instant de début de la promo actuelle),
      // seul `previousEffectiveCents` (le tarif qui s'achevait à cet instant) appartient à la période antérieure.
      if (typeof h.previousEffectiveCents === "number" && h.previousEffectiveCents > 0) {
        candidates.push(h.previousEffectiveCents);
      }
    }
  }

  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

async function loadPricingConfigAndHistory(options?: {
  strict?: boolean;
  bypassCache?: boolean;
  now?: Date;
}): Promise<{ cfg: PricingConfigDoc; history: PricingHistoryEntry[] }> {
  const nowMs = Date.now();
  if (!options?.bypassCache && serverPricingCache && serverPricingCache.expiresAtMs > nowMs) {
    return { cfg: serverPricingCache.cfg, history: serverPricingCache.history };
  }
  const db = getAdminFirestore();

  // On lit les 200 dernières entrées d'historique par ordre chronologique décroissant (sans filtre de date restrictif à 60j)
  // afin de toujours connaître le tarif en vigueur au début de la fenêtre de 30 jours, même s'il a été fixé il y a plus de 60 jours.
  const [cfg, histSnap] = await Promise.all([
    getPricingConfigDoc({ strict: options?.strict, bypassCache: true }),
    db
      .collection(HISTORY_COLLECTION)
      .orderBy("changedAt", "desc")
      .limit(200)
      .get()
      .catch((err) => {
        if (options?.strict) throw err;
        return null;
      }),
  ]);

  const history: PricingHistoryEntry[] = histSnap
    ? histSnap.docs.map((d) => d.data() as PricingHistoryEntry)
    : [];

  serverPricingCache = {
    cfg,
    history,
    expiresAtMs: nowMs + 15_000,
  };
  return { cfg, history };
}

export async function getPublicPricingSnapshot(
  now = new Date(),
  options?: { bypassCache?: boolean }
): Promise<PublicPricingSnapshot> {
  const { cfg, history } = await loadPricingConfigAndHistory({
    strict: false,
    bypassCache: options?.bypassCache,
    now,
  });
  const skus = {} as Record<SkuId, ResolvedSkuPrice>;
  for (const id of Object.keys(DEFAULT_SKUS) as SkuId[]) {
    const skuCfg = cfg.skus[id] ?? DEFAULT_SKUS[id];
    const priorLowest = computePrior30dReferencePrice(skuCfg, history, now);
    skus[id] = resolveSkuPrice(skuCfg, now, priorLowest);
  }
  return {
    version: cfg.version,
    generatedAt: now.toISOString(),
    skus,
  };
}

/**
 * Version stricte utilisée lors du paiement Stripe Checkout :
 * contourne le cache mémoire local pour toujours lire le dernier tarif validé dans Firestore,
 * et lève une exception si Firestore est en panne afin de ne jamais facturer un prix par défaut obsolète.
 */
export async function getPublicPricingSnapshotStrict(now = new Date()): Promise<PublicPricingSnapshot> {
  const { cfg, history } = await loadPricingConfigAndHistory({
    strict: true,
    bypassCache: true,
    now,
  });
  const skus = {} as Record<SkuId, ResolvedSkuPrice>;
  for (const id of Object.keys(DEFAULT_SKUS) as SkuId[]) {
    const skuCfg = cfg.skus[id] ?? DEFAULT_SKUS[id];
    const priorLowest = computePrior30dReferencePrice(skuCfg, history, now);
    skus[id] = resolveSkuPrice(skuCfg, now, priorLowest);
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
    if (!snap.exists) return {};
    const data = snap.data() as Record<string, unknown>;
    return {
      accountId: typeof data.accountId === "string" ? data.accountId : undefined,
      productDataSourceId:
        typeof data.productDataSourceId === "string" ? data.productDataSourceId : undefined,
      promotionDataSourceId:
        typeof data.promotionDataSourceId === "string" ? data.promotionDataSourceId : undefined,
      developerEmail: typeof data.developerEmail === "string" ? data.developerEmail : undefined,
      gcpRegisteredAt: typeof data.gcpRegisteredAt === "string" ? data.gcpRegisteredAt : null,
      gcpRegisteredProjectId:
        typeof data.gcpRegisteredProjectId === "string" ? data.gcpRegisteredProjectId : null,
    };
  } catch {
    return {};
  }
}

/**
 * Enregistre uniquement les identifiants non secrets de configuration Merchant Center (Account ID, Data Source IDs, email développeur).
 * SÉCURITÉ : ne stocke JAMAIS de clé privée dans Firestore (et supprime tout ancien champ `serviceAccountPrivateKey` éventuel).
 */
export async function saveMerchantCredentials(
  input: Partial<MerchantCredentialsConfig>,
  adminEmail: string
): Promise<void> {
  const db = getAdminFirestore();
  const ref = db.collection(SETTINGS_COLLECTION).doc(MERCHANT_SETTINGS_DOC_ID);
  const existing = await getStoredMerchantCredentials();
  const next: Partial<MerchantCredentialsConfig> = {
    ...existing,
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
  invalidateServerPricingMemoryCache();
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

export async function runFullCommercialSync(
  trigger: string,
  options?: { skipIndexNow?: boolean; transitionFingerprint?: string }
): Promise<SyncStatusState> {
  const holder = `${trigger}_${crypto.randomUUID().slice(0, 8)}`;
  const locked = await acquireSyncLock(holder);
  const db = getAdminFirestore();
  const statusRef = db.collection(SETTINGS_COLLECTION).doc(SYNC_STATUS_DOC_ID);

  if (!locked) {
    // Le verrou est actuellement détenu par une autre synchronisation en cours :
    // retourner un état explicite de synchronisation différée (`executed: false, lockDeferred: true`)
    // afin qu'aucune tâche en file ne soit considérée à tort comme terminée sur la base d'un ancien résultat.
    const existing = await statusRef.get().catch(() => null);
    const prev = existing && existing.exists ? (existing.data() as SyncStatusState) : null;
    return {
      lastSyncAt: prev?.lastSyncAt ?? null,
      lastTrigger: trigger,
      cacheRevalidatedAt: prev?.cacheRevalidatedAt ?? null,
      indexNow: prev?.indexNow ?? {
        status: "idle",
        httpStatus: 0,
        submittedUrls: [],
        syncedAt: null,
      },
      merchantProducts: prev?.merchantProducts ?? {
        porte_clef_qr: null,
        porte_clef_nfc: null,
      },
      pendingQueueCount: prev?.pendingQueueCount ?? 1,
      lastTransitionFingerprint: prev?.lastTransitionFingerprint,
      lockDeferred: true,
      executed: false,
    };
  }

  try {
    const cacheRevalidatedAt = revalidateCommercialPages();
    const [cfg, storedCreds] = await Promise.all([
      getPricingConfigDoc({ bypassCache: true }),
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
      lockDeferred: false,
      executed: true,
    };

    await statusRef.set(state);
    return state;
  } finally {
    if (locked) await releaseSyncLock(holder);
  }
}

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

  const updatedResult = await db.runTransaction(async (tx) => {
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

    // Enregistrer un job persistant dans `pricing_sync_queue` DANS LA MÊME TRANSACTION que la mise à jour tarifaire
    // AVANT toute tentative de synchronisation réseau, afin de garantir une reprise automatique en cas d'interruption du serveur.
    const jobRef = db.collection(SYNC_QUEUE_COLLECTION).doc();
    const syncJob: SyncQueueJob = {
      id: jobRef.id,
      reason: `admin_update:${skuId}`,
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: nowIso,
      status: "pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    tx.set(jobRef, syncJob);

    return { nextConfig, syncJobId: jobRef.id };
  });

  invalidateServerPricingMemoryCache();
  const currentSnapshot = await getPublicPricingSnapshot(now, { bypassCache: true });
  const syncStatus = await runFullCommercialSync(`admin_update:${skuId}`, {
    transitionFingerprint: computeSaleStateFingerprint(currentSnapshot),
  });

  // Si et seulement si la synchronisation s'est réellement exécutée (`syncStatus.executed === true`)
  // et a réussi sans erreur, marquer le job transactionnel comme `completed`.
  // Si le verrou était déjà pris (`lockDeferred: true`), le job reste en `pending` pour être repris.
  if (syncStatus.executed && !syncStatus.lockDeferred) {
    const qrErr = syncStatus.merchantProducts.porte_clef_qr?.lifecycleState === "error";
    const nfcErr = syncStatus.merchantProducts.porte_clef_nfc?.lifecycleState === "error";
    const idxErr = syncStatus.indexNow.status === "error";
    if (!qrErr && !nfcErr && !idxErr) {
      await db
        .collection(SYNC_QUEUE_COLLECTION)
        .doc(updatedResult.syncJobId)
        .update({ status: "completed", attempts: 1, updatedAt: new Date().toISOString() })
        .catch(() => {});
    } else {
      await db
        .collection(SYNC_QUEUE_COLLECTION)
        .doc(updatedResult.syncJobId)
        .update({
          attempts: 1,
          nextAttemptAt: new Date(Date.now() + 60_000).toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .catch(() => {});
    }
  }

  return { config: updatedResult.nextConfig, syncStatus };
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

  const appliesTo: Array<"porteClef" | "numerique"> =
    Array.isArray(input.appliesTo) && input.appliesTo.length > 0
      ? input.appliesTo
      : ["porteClef", "numerique"];

  // Un code promotionnel exclusivement numérique ne doit JAMAIS être synchronisé avec Google Merchant Promotions
  // (le catalogue Merchant ne contient que les porte-clés physiques).
  const canSyncMerchant = kind === "public" && appliesTo.includes("porteClef");

  const docData: PromoCodeDoc = {
    code,
    kind,
    discountType: input.discountType === "percent" ? "percent" : "amount",
    value: val,
    appliesTo,
    minAmountCents: Math.max(0, Math.round(Number(input.minAmountCents ?? 0))),
    startsAt: startIso,
    endsAt: endIso,
    maxRedemptions:
      kind === "single_use"
        ? 1
        : input.maxRedemptions && Number(input.maxRedemptions) > 0
          ? Math.round(Number(input.maxRedemptions))
          : null,
    redeemedCount: prev?.redeemedCount ?? 0,
    reservations: prev?.reservations ?? {},
    active: true,
    syncToMerchantPromotions: canSyncMerchant && Boolean(input.syncToMerchantPromotions),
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

  await ref.set({ ...docData, updatedBy: adminEmail });
  return docData;
}

/**
 * Active ou désactive un code promotionnel et répercute immédiatement la modification
 * (y compris la désactivation) sur Google Merchant Promotions API v1 si le code y était publié.
 */
export async function togglePromoCodeActive(codeRaw: string, active: boolean): Promise<void> {
  const code = normalizePromoCode(codeRaw);
  if (!code) return;
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const snap = await ref.get();
  if (!snap.exists) return;
  const promo = snap.data() as PromoCodeDoc;
  const nextPromo: PromoCodeDoc = {
    ...promo,
    active: Boolean(active),
    updatedAt: new Date().toISOString(),
  };

  const patch: Record<string, unknown> = {
    active: nextPromo.active,
    updatedAt: nextPromo.updatedAt,
  };

  if (nextPromo.kind === "public" && nextPromo.syncToMerchantPromotions) {
    const storedCreds = await getStoredMerchantCredentials();
    const res = await syncPublicPromoToMerchant(nextPromo, storedCreds);
    patch.merchantPromotionId = res.promotionId;
    patch.merchantStatus = res.status;
    patch.merchantStatusMessage = res.message ?? null;
  }

  await ref.update(patch);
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
  excludeCapsuleId?: string
): number {
  if (!reservations) return 0;
  let count = 0;
  for (const [capId, r] of Object.entries(reservations)) {
    if (excludeCapsuleId && capId === excludeCapsuleId) continue;
    // Tant qu'une réservation est en statut `"reserved"` (et n'a pas été formellement vérifiée/libérée auprès de Stripe),
    // elle reste comptabilisée comme active, même si son horodatage `expiresAt` est dépassé.
    if (r && r.status === "reserved") {
      count++;
    }
  }
  return count;
}

/**
 * Vérifie à la volée auprès de Stripe toutes les réservations d'un code dont l'échéance `expiresAt` est dépassée :
 * - Si la session Stripe est confirmée `payment_status === "paid"`, consomme définitivement le coupon (`finalizePromoRedemptionTransaction`).
 * - Si la session Stripe est confirmée non payée / expirée (`payment_status !== "paid"`), libère la réservation (`releasePromoReservationTransaction`).
 * - Si l'appel à Stripe échoue (erreur réseau / timeout), NE LIBÈRE JAMAIS la réservation : on attend la confirmation réelle de l'état de la session.
 * - Si une réservation orpheline sans `sessionId` a dépassé son échéance depuis plus de 10 minutes (la création de session Stripe n'avait pas abouti), elle peut être libérée.
 */
/**
 * Confirme auprès de Stripe l'état final d'une session associée à une réservation de coupon :
 * - Si la session est payée (`payment_status === "paid"`), consomme définitivement le coupon.
 * - Si la session est déjà `status === "expired"` et non payée, libère la réservation.
 * - Si la session est encore `status === "open"` alors que l'échéance locale est dépassée, tente de l'expirer sur Stripe (`stripe.checkout.sessions.expire`)
 *   SANS ignorer une éventuelle erreur : la réservation n'est libérée QUE SI Stripe confirme formellement que la session est désormais `"expired"`
 *   et ne peut plus être payée. Si la session a été payée entre-temps pendant l'appel à `expire()`, la relit et consomme le coupon.
 */
async function confirmAndSettleStripePromoSession(params: {
  stripe: Stripe;
  code: string;
  capsuleId: string;
  sessionId: string;
  customerEmail?: string;
  isPastExpiry: boolean;
}): Promise<"consumed" | "released" | "deferred"> {
  const { stripe, code, capsuleId, sessionId, customerEmail, isPastExpiry } = params;
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  if (session.payment_status === "paid") {
    await finalizePromoRedemptionTransaction({
      codeRaw: code,
      capsuleId,
      sessionId,
      customerEmail: session.customer_details?.email ?? customerEmail,
    });
    return "consumed";
  }

  if (session.status === "expired") {
    await releasePromoReservationTransaction({
      codeRaw: code,
      capsuleId,
      sessionId,
    });
    return "released";
  }

  if (session.status === "open" && isPastExpiry) {
    try {
      const expiredSession = await stripe.checkout.sessions.expire(sessionId);
      if (expiredSession.payment_status === "paid") {
        await finalizePromoRedemptionTransaction({
          codeRaw: code,
          capsuleId,
          sessionId,
          customerEmail: expiredSession.customer_details?.email ?? customerEmail,
        });
        return "consumed";
      }
      if (expiredSession.status !== "expired") {
        return "deferred";
      }
      await releasePromoReservationTransaction({
        codeRaw: code,
        capsuleId,
        sessionId,
      });
      return "released";
    } catch (expireErr) {
      // Ne JAMAIS ignorer l'échec de `sessions.expire()` pour libérer à l'aveugle :
      // relire la session au cas où elle viendrait d'être payée ou d'expirer à la seconde près ; sinon différer.
      const recheck = await stripe.checkout.sessions.retrieve(sessionId);
      if (recheck.payment_status === "paid") {
        await finalizePromoRedemptionTransaction({
          codeRaw: code,
          capsuleId,
          sessionId,
          customerEmail: recheck.customer_details?.email ?? customerEmail,
        });
        return "consumed";
      }
      if (recheck.status === "expired") {
        await releasePromoReservationTransaction({
          codeRaw: code,
          capsuleId,
          sessionId,
        });
        return "released";
      }
      throw expireErr;
    }
  }

  return "deferred";
}

export async function verifyExpiredReservationsForCodeWithStripe(
  codeRaw: string,
  now = new Date()
): Promise<void> {
  const code = normalizePromoCode(codeRaw);
  if (!code) return;
  const db = getAdminFirestore();
  const snap = await db.collection(PROMOS_COLLECTION).doc(code).get();
  if (!snap.exists) return;
  const promo = snap.data() as PromoCodeDoc;
  const reservations = promo.reservations ?? {};
  const nowMs = now.getTime();
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const stripe = stripeKey ? new Stripe(stripeKey, { apiVersion: "2026-03-25.dahlia" }) : null;

  for (const [capsuleId, resv] of Object.entries(reservations)) {
    if (!resv || resv.status !== "reserved") continue;
    const expiresAtMs = Date.parse(resv.expiresAt);
    if (Number.isNaN(expiresAtMs) || expiresAtMs > nowMs) continue;

    if (resv.sessionId) {
      if (!stripe) continue; // Sans client Stripe, impossible de confirmer : on ne libère pas
      try {
        await confirmAndSettleStripePromoSession({
          stripe,
          code,
          capsuleId,
          sessionId: resv.sessionId,
          customerEmail: resv.customerEmail,
          isPastExpiry: true,
        });
      } catch (err) {
        // RÈGLE CRITIQUE : ne JAMAIS libérer une réservation si la consultation ou l'expiration Stripe échoue.
        console.warn(
          `[pricing] Consultation/expiration Stripe échouée pour la session ${resv.sessionId} (code ${code}) — réservation conservée:`,
          (err as Error).message
        );
      }
    } else if (nowMs - expiresAtMs >= 10 * 60_000) {
      // Réservation sans sessionId (aucune session Stripe n'a jamais été attachée) et expirée depuis >10 min
      await releasePromoReservationTransaction({
        codeRaw: code,
        capsuleId,
      }).catch(() => {});
    }
  }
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
  const now = params.now ?? new Date();
  // Vérifier à la volée auprès de Stripe toute réservation expirée sur ce code avant de décider s'il est disponible
  await verifyExpiredReservationsForCodeWithStripe(code, now).catch(() => {});

  const db = getAdminFirestore();
  const snap = await db.collection(PROMOS_COLLECTION).doc(code).get();
  if (!snap.exists) {
    return { valid: false, code, discountCents: 0, finalAmountCents: subtotal, error: "Code promotionnel introuvable." };
  }
  const promo = snap.data() as PromoCodeDoc;
  const nowMs = now.getTime();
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
  const activeHeld = countActiveReservations(promo.reservations);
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
  const now = params.now ?? new Date();
  // Avant d'ouvrir la transaction Firestore, vérifier à la volée auprès de Stripe toute réservation expirée sur ce code.
  // Si Stripe confirme qu'une ancienne session est expirée/non payée, elle est libérée proprement ;
  // si Stripe est injoignable ou si la session a été payée, la réservation n'est jamais libérée à l'aveugle.
  await verifyExpiredReservationsForCodeWithStripe(code, now).catch(() => {});

  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const activeResRef = db.collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION).doc(params.capsuleId);
  const holdMs = params.holdDurationMs ?? 35 * 60 * 1000;

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error("Code promotionnel introuvable.");
    }
    const promo = snap.data() as PromoCodeDoc;
    const nowMs = now.getTime();
    if (!promo.active) throw new Error("Ce code promotionnel est désactivé.");
    if (!promo.appliesTo.includes(params.productType)) {
      throw new Error("Ce code ne s'applique pas à ce produit.");
    }
    if (nowMs < Date.parse(promo.startsAt)) throw new Error("Ce code promotionnel n'est pas encore actif.");
    if (nowMs > Date.parse(promo.endsAt)) throw new Error("Ce code promotionnel a expiré.");

    const existingReservations = { ...(promo.reservations ?? {}) };
    const activeHeld = countActiveReservations(existingReservations, params.capsuleId);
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
    const expiresAtIso = new Date(nowMs + holdMs).toISOString();

    existingReservations[params.capsuleId] = {
      capsuleId: params.capsuleId,
      customerEmail: params.customerEmail ?? "",
      reservedAt: nowIso,
      expiresAt: expiresAtIso,
      status: "reserved",
      updatedAt: nowIso,
    };

    tx.update(ref, {
      reservations: existingReservations,
      updatedAt: nowIso,
    });

    // Indexer la réservation active dans la collection dédiée `promo_active_reservations`
    // avec `nextCheckAt` (+5 min) pour trier par prochaine date de vérification et ne jamais bloquer la file au-delà de 40 documents.
    const nextCheckAtIso = new Date(nowMs + 5 * 60_000).toISOString();
    const activeIndexDoc: ActivePromoReservationDoc = {
      capsuleId: params.capsuleId,
      code,
      customerEmail: params.customerEmail ?? "",
      reservedAt: nowIso,
      expiresAt: expiresAtIso,
      nextCheckAt: nextCheckAtIso,
      updatedAt: nowIso,
    };
    tx.set(activeResRef, activeIndexDoc);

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
 * Associe l'identifiant réel de la session Stripe (`session.id`) à la réservation du coupon
 * et met à jour l'index `promo_active_reservations`.
 */
export async function attachSessionToPromoReservation(params: {
  codeRaw?: string | null;
  capsuleId: string;
  sessionId: string;
}): Promise<void> {
  const code = normalizePromoCode(params.codeRaw ?? "");
  if (!code || !params.capsuleId || !params.sessionId) {
    throw new Error("Paramètres manquants pour associer la session Stripe à la réservation.");
  }
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const activeResRef = db.collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION).doc(params.capsuleId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error(`Code promotionnel ${code} introuvable lors de l'association de session.`);
    }
    const promo = snap.data() as PromoCodeDoc;
    const reservations = { ...(promo.reservations ?? {}) };
    const existing = reservations[params.capsuleId];
    if (!existing) {
      throw new Error(`Aucune réservation trouvée pour la capsule ${params.capsuleId} sur le code ${code}.`);
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    reservations[params.capsuleId] = {
      ...existing,
      sessionId: params.sessionId,
      updatedAt: nowIso,
    };
    tx.update(ref, { reservations, updatedAt: nowIso });
    tx.set(
      activeResRef,
      {
        capsuleId: params.capsuleId,
        code,
        sessionId: params.sessionId,
        customerEmail: existing.customerEmail ?? "",
        reservedAt: existing.reservedAt,
        expiresAt: existing.expiresAt,
        nextCheckAt: new Date(nowMs + 5 * 60_000).toISOString(),
        updatedAt: nowIso,
      },
      { merge: true }
    );
  });
}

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
  const activeResRef = db.collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION).doc(params.capsuleId);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new Error(`Code promotionnel ${code} introuvable lors de la finalisation.`);
    }
    const promo = snap.data() as PromoCodeDoc;
    const reservations = { ...(promo.reservations ?? {}) };
    const existing = reservations[params.capsuleId];

    if (!existing) {
      throw new Error(
        `Aucune réservation existante trouvée sur le code ${code} pour la capsule ${params.capsuleId}.`
      );
    }

    if (existing.status === "consumed") {
      if (params.sessionId && existing.sessionId && existing.sessionId !== params.sessionId) {
        throw new Error(
          `Incohérence de session Stripe sur la réservation déjà consommée (${existing.sessionId} !== ${params.sessionId}).`
        );
      }
      tx.delete(activeResRef);
      return { finalized: true, alreadyConsumed: true };
    }

    if (
      existing.sessionId &&
      params.sessionId &&
      existing.sessionId !== params.sessionId
    ) {
      throw new Error(
        `Le sessionId Stripe (${params.sessionId}) ne correspond pas à la réservation (${existing.sessionId}) de la capsule ${params.capsuleId}.`
      );
    }

    const nowIso = new Date().toISOString();
    reservations[params.capsuleId] = {
      ...existing,
      capsuleId: params.capsuleId,
      sessionId: params.sessionId ?? existing.sessionId,
      customerEmail: params.customerEmail ?? existing.customerEmail ?? "",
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
    tx.delete(activeResRef);

    return { finalized: true, alreadyConsumed: false };
  });
}

export async function releasePromoReservationTransaction(params: {
  codeRaw?: string | null;
  capsuleId: string;
  sessionId?: string;
}): Promise<{ released: boolean }> {
  const code = normalizePromoCode(params.codeRaw ?? "");
  if (!code || !params.capsuleId) return { released: false };
  const db = getAdminFirestore();
  const ref = db.collection(PROMOS_COLLECTION).doc(code);
  const activeResRef = db.collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION).doc(params.capsuleId);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.delete(activeResRef);
      return { released: false };
    }
    const promo = snap.data() as PromoCodeDoc;
    const reservations = { ...(promo.reservations ?? {}) };
    const existing = reservations[params.capsuleId];
    if (!existing || existing.status !== "reserved") {
      tx.delete(activeResRef);
      return { released: false };
    }
    if (existing.sessionId && params.sessionId && existing.sessionId !== params.sessionId) {
      throw new Error(
        `Impossible de libérer la réservation : sessionId incompatible (${params.sessionId} !== ${existing.sessionId}).`
      );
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
    tx.delete(activeResRef);
    return { released: true };
  });
}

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

/**
 * Réconciliation automatique des réservations de coupons avec l'API Stripe :
 * - N'interroge JAMAIS toute la collection `promo_codes`.
 * - Utilise la collection d'index `promo_active_reservations` triée par `nextCheckAt` croissant (`orderBy("nextCheckAt", "asc").limit(40)`)
 *   et repousse `nextCheckAt` (+5 min) lorsqu'une réservation est encore en cours de paiement afin que la limite de 40 documents
 *   ne bloque jamais le traitement des réservations suivantes (rotation équitable).
 * - Ne libère JAMAIS une réservation si la consultation de Stripe ou `stripe.checkout.sessions.expire()` échoue :
 *   la libération n'intervient qu'après confirmation que la session ne peut plus être payée.
 */
export async function reconcileStalePromoReservationsWithStripe(now = new Date()): Promise<{
  reconciledConsumed: number;
  reconciledReleased: number;
}> {
  let reconciledConsumed = 0;
  let reconciledReleased = 0;
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) return { reconciledConsumed, reconciledReleased };

  try {
    const db = getAdminFirestore();
    const activeSnap = await db
      .collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION)
      .orderBy("nextCheckAt", "asc")
      .limit(40)
      .get();

    // Si la collection compte moins de 40 documents retournés par l'index `nextCheckAt`,
    // récupérer aussi d'éventuelles anciennes réservations créées avant l'introduction du champ `nextCheckAt`
    // (car Firestore `.orderBy("nextCheckAt")` exclut les documents où `nextCheckAt` est absent).
    const docsById = new Map(activeSnap.docs.map((d) => [d.id, d]));
    if (docsById.size < 40) {
      const fallbackSnap = await db
        .collection(PROMO_ACTIVE_RESERVATIONS_COLLECTION)
        .limit(40)
        .get();
      for (const d of fallbackSnap.docs) {
        if (!docsById.has(d.id) && docsById.size < 40) {
          docsById.set(d.id, d);
        }
      }
    }
    if (docsById.size === 0) return { reconciledConsumed, reconciledReleased };

    const stripe = new Stripe(stripeKey, { apiVersion: "2026-03-25.dahlia" });
    const nowMs = now.getTime();
    const nowIso = now.toISOString();

    for (const doc of docsById.values()) {
      const resv = doc.data() as ActivePromoReservationDoc;
      if (!resv || !resv.capsuleId || !resv.code) continue;
      const nextCheckMs = resv.nextCheckAt ? Date.parse(resv.nextCheckAt) : 0;
      const expiresAtMs = Date.parse(resv.expiresAt);
      const isPastExpiry = !Number.isNaN(expiresAtMs) && nowMs >= expiresAtMs;
      const isDueForCheck = isPastExpiry || Number.isNaN(nextCheckMs) || nextCheckMs <= nowMs;

      if (!isDueForCheck) continue;

      if (resv.sessionId) {
        try {
          const outcome = await confirmAndSettleStripePromoSession({
            stripe,
            code: resv.code,
            capsuleId: resv.capsuleId,
            sessionId: resv.sessionId,
            customerEmail: resv.customerEmail,
            isPastExpiry,
          });
          if (outcome === "consumed") {
            reconciledConsumed++;
          } else if (outcome === "released") {
            reconciledReleased++;
          } else {
            // La session est toujours "open" et non expirée : avancer `nextCheckAt` de 5 minutes (ou à `expiresAt`)
            // pour placer ce document en fin de file et permettre aux réservations suivantes d'être traitées.
            const nextMs = !Number.isNaN(expiresAtMs)
              ? Math.min(expiresAtMs, nowMs + 5 * 60_000)
              : nowMs + 5 * 60_000;
            await doc.ref
              .update({
                nextCheckAt: new Date(Math.max(nowMs + 30_000, nextMs)).toISOString(),
                updatedAt: nowIso,
              })
              .catch(() => {});
          }
        } catch (stripeErr) {
          // En cas d'erreur réseau/API Stripe ou d'échec de `sessions.expire()` :
          // NE JAMAIS libérer la réservation, et décaler `nextCheckAt` de 60 s pour ne pas bloquer la tête de file.
          console.warn(
            `[pricing] Réconciliation Stripe différée pour session ${resv.sessionId} (capsule ${resv.capsuleId}):`,
            (stripeErr as Error).message
          );
          await doc.ref
            .update({
              nextCheckAt: new Date(nowMs + 60_000).toISOString(),
              updatedAt: nowIso,
            })
            .catch(() => {});
        }
      } else if (isPastExpiry && nowMs - expiresAtMs >= 10 * 60_000) {
        // Réservation orpheline sans sessionId (aucune session Stripe n'a jamais pu être attachée) et expirée depuis >10 min
        await releasePromoReservationTransaction({
          codeRaw: resv.code,
          capsuleId: resv.capsuleId,
        }).catch(() => {});
        reconciledReleased++;
      } else {
        await doc.ref
          .update({
            nextCheckAt: new Date(nowMs + 2 * 60_000).toISOString(),
            updatedAt: nowIso,
          })
          .catch(() => {});
      }
    }
  } catch (err) {
    console.warn("[pricing] reconcileStalePromoReservationsWithStripe warning:", (err as Error).message);
  }

  return { reconciledConsumed, reconciledReleased };
}

/**
 * Vérifie de façon transactionnelle (sans doublons d'historique en cas d'exécutions concurrentes) :
 * 1. L'enregistrement d'une tâche persistante dans la même transaction que la nouvelle empreinte tarifaire, AVANT toute tentative de synchronisation
 * 2. Les transitions automatiques de début et de fin de promotion programmée (`scheduled_sale_transition`)
 * 3. Le renouvellement automatique indépendant des deux références Google Merchant (`porte_clef_qr` ET `porte_clef_nfc`) avant l'expiration des 30 jours (seuil de 24 jours)
 * 4. La réconciliation automatique des réservations de coupons avec Stripe
 */
export async function maybeProcessTransitionsOnPublicRead(now = new Date()): Promise<void> {
  const snapshot = await getPublicPricingSnapshot(now);
  const fp = computeSaleStateFingerprint(snapshot);
  const nowMs = now.getTime();
  const fpChanged = Boolean(lastObservedFingerprint && lastObservedFingerprint !== fp);
  const cooldownElapsed = nowMs - lastBackgroundCheckAtMs >= 60_000;

  if (!fpChanged && !cooldownElapsed) {
    return;
  }
  lastObservedFingerprint = fp;
  lastBackgroundCheckAtMs = nowMs;
  await processDueScheduledTransitionsAndQueue(now);
}

export async function processDueScheduledTransitionsAndQueue(now = new Date()): Promise<{
  transitionDetected: boolean;
  retriedJobs: number;
  catalogRenewed: boolean;
  syncStatus: SyncStatusState | null;
}> {
  const db = getAdminFirestore();
  const statusRef = db.collection(SETTINGS_COLLECTION).doc(SYNC_STATUS_DOC_ID);

  // Réconciliation automatique des réservations de coupons avec Stripe en tâche préalable
  await reconcileStalePromoReservationsWithStripe(now).catch(() => {});

  const [cfg, snapshot] = await Promise.all([
    getPricingConfigDoc({ bypassCache: true }),
    getPublicPricingSnapshot(now, { bypassCache: true }),
  ]);

  const currentFp = computeSaleStateFingerprint(snapshot);
  const nowIso = now.toISOString();

  // Transaction atomique : met à jour `lastTransitionFingerprint`, écrit l'historique de transition ET crée la tâche persistante
  // dans `pricing_sync_queue` AVANT toute tentative de synchronisation externe.
  const txOutcome = await db.runTransaction(async (tx) => {
    const statusSnap = await tx.get(statusRef);
    const prevStatus = statusSnap.exists ? (statusSnap.data() as SyncStatusState) : null;
    const prevFp = prevStatus?.lastTransitionFingerprint ?? "";
    const transition = Boolean(prevFp && prevFp !== currentFp);

    // Vérifier indépendamment la date de dernière synchronisation réussie des deux références QR et NFC
    const qrDetail = prevStatus?.merchantProducts?.porte_clef_qr;
    const nfcDetail = prevStatus?.merchantProducts?.porte_clef_nfc;
    const qrSyncedAtMs =
      qrDetail && qrDetail.lifecycleState !== "error" && qrDetail.syncedAt
        ? Date.parse(qrDetail.syncedAt)
        : 0;
    const nfcSyncedAtMs =
      nfcDetail && nfcDetail.lifecycleState !== "error" && nfcDetail.syncedAt
        ? Date.parse(nfcDetail.syncedAt)
        : 0;

    const qrNeedsRenewal =
      Boolean(prevFp) &&
      (qrSyncedAtMs === 0 || now.getTime() - qrSyncedAtMs >= MERCHANT_CATALOG_RENEWAL_MS);
    const nfcNeedsRenewal =
      Boolean(prevFp) &&
      (nfcSyncedAtMs === 0 || now.getTime() - nfcSyncedAtMs >= MERCHANT_CATALOG_RENEWAL_MS);
    const needsCatalogRenewal =
      Boolean(prevFp) &&
      (qrSyncedAtMs > 0 || nfcSyncedAtMs > 0) &&
      (qrNeedsRenewal || nfcNeedsRenewal);

    let enqueuedJobId: string | null = null;

    if (!prevFp || transition || needsCatalogRenewal) {
      tx.set(
        statusRef,
        {
          ...(prevStatus ?? {}),
          lastTransitionFingerprint: currentFp,
        },
        { merge: true }
      );

      // Enregistrer la tâche persistante dans la même transaction que la nouvelle empreinte tarifaire,
      // avant toute tentative de synchronisation réseau
      if (transition || needsCatalogRenewal) {
        const jobRef = db.collection(SYNC_QUEUE_COLLECTION).doc();
        enqueuedJobId = jobRef.id;
        const job: SyncQueueJob = {
          id: jobRef.id,
          reason: transition ? "scheduled_sale_transition" : "merchant_catalog_auto_renewal",
          attempts: 0,
          maxAttempts: 5,
          nextAttemptAt: nowIso,
          status: "pending",
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        tx.set(jobRef, job);
      }
    }

    if (transition) {
      const prevMap = parseSaleStateFingerprint(prevFp);
      for (const skuId of Object.keys(snapshot.skus) as SkuId[]) {
        const cur = snapshot.skus[skuId];
        const prev = prevMap[skuId];
        if (prev && (prev.effectiveCents !== cur.effectivePriceCents || prev.saleState !== cur.saleState)) {
          const deterministicId = `auto_${skuId}_${cur.saleState}_${nowIso.slice(0, 16).replace(/[^0-9A-Za-z]/g, "")}`;
          const histRef = db.collection(HISTORY_COLLECTION).doc(deterministicId);
          const reason =
            cur.saleState === "active"
              ? "Début automatique de promotion programmée"
              : cur.saleState === "expired"
                ? "Fin automatique de promotion programmée"
                : "Transition automatique de tarif";
          const entry: PricingHistoryEntry = {
            id: deterministicId,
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
          tx.set(histRef, entry);
        }
      }
    }

    return {
      prevStatus,
      hadPrevFp: Boolean(prevFp),
      transitionDetected: transition,
      needsCatalogRenewal,
      enqueuedJobId,
    };
  });

  const queueSnap = await db.collection(SYNC_QUEUE_COLLECTION).where("status", "==", "pending").get();
  const dueJobs = queueSnap.docs
    .map((d) => d.data() as SyncQueueJob)
    .filter((j) => j.nextAttemptAt <= nowIso && j.attempts < j.maxAttempts);

  if (
    !txOutcome.transitionDetected &&
    !txOutcome.needsCatalogRenewal &&
    dueJobs.length === 0 &&
    txOutcome.hadPrevFp
  ) {
    return {
      transitionDetected: false,
      retriedJobs: 0,
      catalogRenewed: false,
      syncStatus: txOutcome.prevStatus,
    };
  }

  const trigger = txOutcome.transitionDetected
    ? "scheduled_sale_transition"
    : txOutcome.needsCatalogRenewal
      ? "merchant_catalog_auto_renewal"
      : dueJobs.length > 0
        ? "retry_queue"
        : "initial_fingerprint";

  const syncStatus = await runFullCommercialSync(trigger, {
    skipIndexNow: !txOutcome.transitionDetected && dueJobs.length === 0,
    transitionFingerprint: currentFp,
  });

  // Si et seulement si la synchronisation s'est réellement exécutée (`syncStatus.executed === true && !syncStatus.lockDeferred`),
  // on met à jour l'état des jobs en file d'attente.
  // Si le verrou était détenu par un autre processus (`lockDeferred === true`), on ne touche PAS aux jobs afin qu'aucune tâche
  // ne soit jamais marquée `completed` sur la base d'un ancien résultat.
  if (syncStatus.executed && !syncStatus.lockDeferred) {
    for (const job of dueJobs) {
      const jobRef = db.collection(SYNC_QUEUE_COLLECTION).doc(job.id);
      const qrErr = syncStatus.merchantProducts.porte_clef_qr?.lifecycleState === "error";
      const nfcErr = syncStatus.merchantProducts.porte_clef_nfc?.lifecycleState === "error";
      const idxErr = syncStatus.indexNow.status === "error";
      if (!qrErr && !nfcErr && !idxErr) {
        await jobRef.update({ status: "completed", attempts: job.attempts + 1, updatedAt: new Date().toISOString() });
      } else {
        const nextAttempts = job.attempts + 1;
        const delayMs = Math.min(3600_000, 60_000 * Math.pow(2, Math.max(0, nextAttempts - 1)));
        await jobRef.update({
          attempts: nextAttempts,
          status: nextAttempts >= job.maxAttempts ? "failed" : "pending",
          nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }

  return {
    transitionDetected: txOutcome.transitionDetected,
    retriedJobs: dueJobs.length,
    catalogRenewed: txOutcome.needsCatalogRenewal,
    syncStatus,
  };
}
