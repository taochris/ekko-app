import { getAdminBucket, getAdminFirestore } from "./firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

/**
 * Statuts d'une capsule post-paiement :
 * - pending                 : créée, paiement non confirmé
 * - paid_awaiting_selection : payée avec option Souvenirs intelligents (+3 €), en attente de la sélection finale et des marque-pages
 * - paid                    : paiement confirmé et sélection validée, fusion prête à démarrer
 * - processing              : fusion en cours côté serveur
 * - ready                   : audio prêt, URL disponible, QR affichable
 * - failed                  : erreur lors de la fusion, bouton "réessayer" possible
 * - expired                 : durée contractuelle de conservation écoulée et fichiers audio supprimés de Firebase Storage
 */
export type CapsuleStatus =
  | "pending"
  | "paid_awaiting_selection"
  | "paid"
  | "processing"
  | "ready"
  | "failed"
  | "expired";

export interface SelectedAudioManifestItem {
  audioId: string;
  storageName?: string;
  filename?: string;
  position: number;
  durationSec: number;
}

export interface BookmarkDraftItem {
  id: string;
  title: string;
  audioId: string;
  offsetInAudioSec: number;
  color?: string;
}

export interface CapsuleBookmark {
  id: string;
  title: string;
  timeSec: number;
  audioId: string;
  offsetInAudioSec?: number;
  displayOrder: number;
  color?: string;
}

export interface CapsuleManifest {
  selectedAudios: SelectedAudioManifestItem[];
  bookmarks: BookmarkDraftItem[];
}

export function getExpirationDate(productType: "numerique" | "porteClef" | undefined, storageOption: number, from = new Date()): Date {
  const expiration = new Date(from);
  if (productType === "porteClef") {
    expiration.setUTCFullYear(expiration.getUTCFullYear() + 20);
    return expiration;
  }
  const days = storageOption === 100 ? 365 : storageOption === 200 ? 730 : 7;
  return new Date(expiration.getTime() + days * 24 * 3600 * 1000);
}

export interface Capsule {
  id: string;
  status: CapsuleStatus;
  uid: string;
  theme: string;
  accentColor: string;
  storageOption: number;
  uploadId: string;
  productType?: "numerique" | "porteClef";
  engraveName?: string;
  format?: string;
  material?: string;
  engravingFont?: string;
  nfcEnabled?: boolean;
  shippingStatus?: "pending" | "to_engrave" | "shipped";
  shippingName?: string;
  shippingAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  sessionId?: string;
  echoId?: string;
  audioUrl?: string;
  expiresAt?: string;
  error?: string;
  smartSearchEnabled?: boolean;
  advancePayment?: boolean;
  isTestOrder?: boolean;
  billedAmountCents?: number;
  promoCode?: string;
  discountCents?: number;
  maxDurationSec?: number;
  manifest?: CapsuleManifest;
  bookmarks?: CapsuleBookmark[];
  createdAt?: string;
  paidAt?: string;
  selectionValidatedAt?: string;
  processingAt?: string;
  readyAt?: string;
  failedAt?: string;
  audioPurgedAt?: string | null;
}

const COLLECTION = "capsules";

export async function createCapsule(data: {
  uid: string;
  theme: string;
  accentColor: string;
  storageOption: number;
  uploadId: string;
  productType?: "numerique" | "porteClef";
  engraveName?: string;
  format?: string;
  material?: string;
  engravingFont?: string;
  nfcEnabled?: boolean;
  customerEmail?: string;
  smartSearchEnabled?: boolean;
  advancePayment?: boolean;
  manifest?: CapsuleManifest;
}): Promise<string> {
  const db = getAdminFirestore();
  const ref = db.collection(COLLECTION).doc();
  const isPorteClef = data.productType === "porteClef";
  await ref.set({
    status: "pending" as CapsuleStatus,
    uid: data.uid,
    theme: data.theme,
    accentColor: data.accentColor,
    storageOption: data.storageOption,
    uploadId: data.uploadId,
    productType: data.productType ?? "numerique",
    smartSearchEnabled: data.smartSearchEnabled === true,
    advancePayment: data.advancePayment === true,
    maxDurationSec: 3600,
    ...(data.manifest ? { manifest: data.manifest } : {}),
    ...(isPorteClef ? {
      engraveName: data.engraveName ?? "",
      format: data.format ?? "",
      material: data.material ?? "bois",
      engravingFont: data.engravingFont ?? "Georgia, serif",
      nfcEnabled: data.nfcEnabled === true,
      shippingStatus: "pending" as const,
    } : {}),
    ...(data.customerEmail ? { customerEmail: data.customerEmail } : {}),
    createdAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function getCapsule(id: string): Promise<Capsule | null> {
  const db = getAdminFirestore();
  const snap = await db.collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  const raw = snap.data() ?? {};
  // Convertir Timestamps Firestore en ISO strings
  const convert = (v: unknown) =>
    v && typeof v === "object" && "toDate" in (v as object)
      ? (v as { toDate: () => Date }).toDate().toISOString()
      : typeof v === "string"
        ? v
        : undefined;
  return {
    id: snap.id,
    status: (raw.status as CapsuleStatus) ?? "pending",
    uid: String(raw.uid ?? ""),
    theme: String(raw.theme ?? "deuil"),
    accentColor: String(raw.accentColor ?? "#c9a96e"),
    storageOption: Number(raw.storageOption ?? 0),
    uploadId: String(raw.uploadId ?? ""),
    productType: raw.productType,
    engraveName: raw.engraveName,
    format: raw.format,
    material: raw.material,
    engravingFont: raw.engravingFont,
    nfcEnabled: raw.nfcEnabled === true,
    shippingStatus: raw.shippingStatus,
    shippingName: raw.shippingName,
    shippingAddress: raw.shippingAddress,
    customerPhone: raw.customerPhone,
    customerEmail: raw.customerEmail,
    sessionId: raw.sessionId,
    echoId: raw.echoId,
    audioUrl: raw.audioUrl,
    expiresAt: raw.expiresAt,
    error: raw.error,
    smartSearchEnabled: raw.smartSearchEnabled === true,
    advancePayment: raw.advancePayment === true,
    isTestOrder: raw.isTestOrder === true,
    billedAmountCents: typeof raw.billedAmountCents === "number" ? raw.billedAmountCents : undefined,
    promoCode: typeof raw.promoCode === "string" ? raw.promoCode : undefined,
    discountCents: typeof raw.discountCents === "number" ? raw.discountCents : undefined,
    maxDurationSec: Number(raw.maxDurationSec ?? 3600),
    manifest: raw.manifest as CapsuleManifest | undefined,
    bookmarks: Array.isArray(raw.bookmarks) ? (raw.bookmarks as CapsuleBookmark[]) : undefined,
    createdAt: convert(raw.createdAt),
    paidAt: convert(raw.paidAt),
    selectionValidatedAt: convert(raw.selectionValidatedAt),
    processingAt: convert(raw.processingAt),
    readyAt: convert(raw.readyAt),
    failedAt: convert(raw.failedAt),
    audioPurgedAt: typeof raw.audioPurgedAt === "string" ? raw.audioPurgedAt : null,
  };
}

export async function updateCapsule(id: string, patch: Record<string, unknown>): Promise<void> {
  const db = getAdminFirestore();
  await db.collection(COLLECTION).doc(id).update(patch);
}

export async function markCapsulePaid(id: string, sessionId: string): Promise<void> {
  await updateCapsule(id, {
    status: "paid",
    sessionId,
    paidAt: FieldValue.serverTimestamp(),
  });
}

export async function markCapsulePaidAwaitingSelection(id: string, sessionId: string): Promise<void> {
  await updateCapsule(id, {
    status: "paid_awaiting_selection",
    smartSearchEnabled: true,
    sessionId,
    paidAt: FieldValue.serverTimestamp(),
  });
}

export async function markCapsuleProcessing(id: string): Promise<void> {
  await updateCapsule(id, {
    status: "processing",
    processingAt: FieldValue.serverTimestamp(),
    error: FieldValue.delete(),
  });
}

export async function markCapsuleReady(
  id: string,
  data: { echoId: string; audioUrl: string; expiresAt: string; bookmarks?: CapsuleBookmark[] }
): Promise<void> {
  await updateCapsule(id, {
    status: "ready",
    echoId: data.echoId,
    audioUrl: data.audioUrl,
    expiresAt: data.expiresAt,
    ...(data.bookmarks ? { bookmarks: data.bookmarks } : {}),
    readyAt: FieldValue.serverTimestamp(),
    audioPurgedAt: FieldValue.delete(),
  });
}

export async function markCapsuleFailed(id: string, error: string): Promise<void> {
  await updateCapsule(id, {
    status: "failed",
    error: error.slice(0, 500),
    failedAt: FieldValue.serverTimestamp(),
  });
}

/**
 * Détecte de façon défensive si une capsule correspond à un porte-clé physique (20 ans de conservation),
 * même sur d'anciennes capsules où `productType` ou d'autres métadonnées seraient incomplètes.
 */
export function isPhysicalKeychainCapsule(raw: Record<string, unknown>): boolean {
  if (raw.productType === "porteClef") return true;
  if (raw.nfcEnabled === true) return true;
  if (typeof raw.engraveName === "string" && raw.engraveName.trim().length > 0) return true;
  if (typeof raw.format === "string" && raw.format.trim().length > 0) return true;
  if (typeof raw.shippingStatus === "string" && raw.shippingStatus.trim().length > 0) return true;
  if (typeof raw.shippingAddress === "string" && raw.shippingAddress.trim().length > 0) return true;
  return false;
}

/**
 * Extrait un horodatage ISO valide depuis un champ Firestore (Timestamp ou string ISO).
 */
export function parseFirestoreIsoDate(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === "object" && v !== null && "toDate" in v && typeof (v as { toDate: unknown }).toDate === "function") {
    const d = (v as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof v === "string") {
    const ms = Date.parse(v);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  return null;
}

/**
 * Calcule la date d'expiration contractuelle effective d'une capsule à partir des données serveur :
 * - Vocapsule numérique 7 jours (`storageOption === 0` ou `7`) : +7 jours
 * - Vocapsule numérique 1 an (`storageOption === 100`) : +1 an (365 jours)
 * - Vocapsule numérique 2 ans (`storageOption === 200`) : +2 ans (730 jours)
 * - Porte-clé physique QR code ou QR code + NFC (`productType === "porteClef"`) : +20 ans
 * Tient compte de toute prolongation/renouvellement éventuel (`expiresAt` plus récent que l'échéance initiale).
 * Retourne `null` si les métadonnées de la capsule sont incomplètes ou incohérentes (règle : en cas de doute, ne jamais supprimer).
 */
export function resolveAuthoritativeExpirationDate(raw: Record<string, unknown>): {
  effectiveExpiresAt: Date | null;
  contractualExpiresAt: Date | null;
  isKeychain: boolean;
  hasValidPayment: boolean;
  metadataComplete: boolean;
  reason?: string;
} {
  const isKeychain = isPhysicalKeychainCapsule(raw);
  const status = typeof raw.status === "string" ? raw.status : "";
  const paidAtIso = parseFirestoreIsoDate(raw.paidAt);
  const readyAtIso = parseFirestoreIsoDate(raw.readyAt);
  const createdAtIso = parseFirestoreIsoDate(raw.createdAt);
  const storedExpiresIso = parseFirestoreIsoDate(raw.expiresAt);
  const sessionId = typeof raw.sessionId === "string" ? raw.sessionId.trim() : "";

  const hasValidPayment =
    (status === "ready" || status === "expired" || status === "paid" || status === "paid_awaiting_selection") &&
    Boolean(paidAtIso || sessionId);

  const storageOpt = typeof raw.storageOption === "number" ? raw.storageOption : Number(raw.storageOption);
  const isValidStorageOption = isKeychain || storageOpt === 0 || storageOpt === 7 || storageOpt === 100 || storageOpt === 200;

  // Date de départ contractuelle : date de mise à disposition de l'audio (`readyAt`), ou à défaut `paidAt`
  const anchorIso = readyAtIso ?? paidAtIso ?? createdAtIso;
  if (!anchorIso || !storedExpiresIso || !isValidStorageOption || !hasValidPayment) {
    return {
      effectiveExpiresAt: null,
      contractualExpiresAt: null,
      isKeychain,
      hasValidPayment,
      metadataComplete: false,
      reason: "incomplete_or_unverified_metadata",
    };
  }

  const anchorDate = new Date(anchorIso);
  const contractualExpiresAt = getExpirationDate(
    isKeychain ? "porteClef" : "numerique",
    isKeychain ? 200 : storageOpt,
    anchorDate
  );
  const storedExpiresAt = new Date(storedExpiresIso);

  // Protection contre les erreurs historiques (ex. porte-clés enregistrés à +2 ans au lieu de +20 ans)
  // et prise en compte des prolongations/renouvellements : on retient toujours la date la plus protectrice (max).
  const effectiveMs = Math.max(contractualExpiresAt.getTime(), storedExpiresAt.getTime());
  return {
    effectiveExpiresAt: new Date(effectiveMs),
    contractualExpiresAt,
    isKeychain,
    hasValidPayment,
    metadataComplete: true,
  };
}

/**
 * Génère une URL de lecture signée temporaire (V4, valable 1 heure, plafonnée à `expiresAt`)
 * et révoque tout accès public permanent éventuel sur le fichier Storage afin que l'URL directe
 * Google Cloud Storage ne permette jamais de contourner l'expiration ou la confidentialité.
 */
export async function getProtectedStorageReadUrl(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  file: any,
  expiresAtIso?: string | null,
  maxTtlMs = 60 * 60 * 1000
): Promise<string> {
  // Révoquer de façon asynchrone et non bloquante l'ACL publique éventuelle (`allUsers`)
  if (file?.acl && typeof file.acl.delete === "function") {
    file.acl.delete({ entity: "allUsers" }).catch(() => {});
  }

  const nowMs = Date.now();
  const expMs = expiresAtIso ? Date.parse(expiresAtIso) : Number.NaN;
  const targetExpiresMs = !Number.isNaN(expMs)
    ? Math.min(nowMs + maxTtlMs, Math.max(nowMs + 5_000, expMs))
    : nowMs + maxTtlMs;

  const [signedUrl] = await file.getSignedUrl({
    version: "v4",
    action: "read",
    expires: targetExpiresMs,
  });
  return signedUrl;
}

export interface ExpiredAudioCleanupResult {
  checkedCount: number;
  purgedCount: number;
  repairedKeychainCount: number;
  skippedProtectedCount: number;
  errorsCount: number;
}

/**
 * Nettoyage automatique par lots limités des fichiers audio arrivés à expiration :
 * - Recherche Firestore indexée sur `expiresAt <= nowIso` (`.where("expiresAt", "<=", nowIso).orderBy("expiresAt", "asc").limit(batchSize)`)
 *   sans jamais parcourir toute la collection `capsules`.
 * - Protection stricte des porte-clés physiques (20 ans) : si un porte-clé avait une date `expiresAt` erronée (< 20 ans),
 *   corrige automatiquement son `expiresAt` à +20 ans et ne supprime jamais ses fichiers.
 * - Protection des anciennes vocapsules aux métadonnées incomplètes : en cas de doute (`!metadataComplete`), ne supprime jamais.
 * - Protection contre les renouvellements simultanés : effectue une transaction Firestore qui relit la capsule et vérifie que
 *   ni `expiresAt`, ni `storageOption`, ni `productType`, ni `status` n'ont changé avant de valider l'expiration.
 * - Opération idempotente : si la suppression Storage avait partiellement échoué, les fichiers restants sont supprimés et
 *   `audioPurgedAt` + `status: "expired"` ne sont posés qu'une fois tous les objets du dossier `echos/` supprimés.
 */
export async function cleanupExpiredAudioFilesBatch(options?: {
  now?: Date;
  batchSize?: number;
  onlyTestOrders?: boolean;
  targetCapsuleIds?: string[];
}): Promise<ExpiredAudioCleanupResult> {
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const batchSize = Math.max(1, Math.min(50, options?.batchSize ?? 25));

  const result: ExpiredAudioCleanupResult = {
    checkedCount: 0,
    purgedCount: 0,
    repairedKeychainCount: 0,
    skippedProtectedCount: 0,
    errorsCount: 0,
  };

  const db = getAdminFirestore();
  const bucket = getAdminBucket();

  // Requête Firestore indexée sur `expiresAt` (ou ciblage explicite de capsules lors des tests isolés)
  let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  if (options?.targetCapsuleIds && options.targetCapsuleIds.length > 0) {
    const snaps = await Promise.all(
      options.targetCapsuleIds.map((id) => db.collection(COLLECTION).doc(id).get())
    );
    docs = snaps.filter((s): s is FirebaseFirestore.QueryDocumentSnapshot => s.exists);
  } else {
    const snap = await db
      .collection(COLLECTION)
      .where("expiresAt", "<=", nowIso)
      .orderBy("expiresAt", "asc")
      .limit(batchSize)
      .get();
    docs = snap.docs;
  }

  for (const doc of docs) {
    result.checkedCount++;
    try {
      const raw = (doc.data() ?? {}) as Record<string, unknown>;
      if (options?.onlyTestOrders && raw.isTestOrder !== true) {
        result.skippedProtectedCount++;
        continue;
      }

      // Idempotence : si déjà marquée `expired` et `audioPurgedAt` présent, pousser `expiresAt` hors de la requête active si nécessaire
      if (raw.status === "expired" && typeof raw.audioPurgedAt === "string" && raw.audioPurgedAt.length > 0) {
        result.skippedProtectedCount++;
        continue;
      }

      const evaluation = resolveAuthoritativeExpirationDate(raw);

      // 1. Métadonnées incomplètes ou paiement non confirmé -> En cas de doute, ne JAMAIS supprimer
      if (!evaluation.metadataComplete || !evaluation.effectiveExpiresAt || !evaluation.contractualExpiresAt) {
        result.skippedProtectedCount++;
        continue;
      }

      // 2. Protection stricte des porte-clés physiques (20 ans) et des capsules prolongées :
      // si la date d'expiration effective calculée côté serveur est dans le futur (> nowMs),
      // corriger `expiresAt` dans Firestore (ex: porte-clé enregistré à 2 ans au lieu de 20 ans) et ne jamais supprimer.
      if (evaluation.effectiveExpiresAt.getTime() > nowMs) {
        const correctedIso = evaluation.effectiveExpiresAt.toISOString();
        if (raw.expiresAt !== correctedIso) {
          await doc.ref.update({
            expiresAt: correctedIso,
            ...(evaluation.isKeychain ? { productType: "porteClef", storageOption: 200 } : {}),
          });
          if (evaluation.isKeychain) {
            result.repairedKeychainCount++;
          }
        }
        result.skippedProtectedCount++;
        continue;
      }

      // Protection additionnelle : un porte-clé de moins de 20 ans d'existence ne peut JAMAIS être supprimé
      if (evaluation.isKeychain) {
        result.skippedProtectedCount++;
        continue;
      }

      // 3. Verrouillage et vérification transactionnelle contre les renouvellements/prolongations simultanés
      const lockCheck = await db.runTransaction(async (tx) => {
        const freshSnap = await tx.get(doc.ref);
        if (!freshSnap.exists) return { proceed: false };
        const freshRaw = (freshSnap.data() ?? {}) as Record<string, unknown>;
        const freshEval = resolveAuthoritativeExpirationDate(freshRaw);
        if (
          !freshEval.metadataComplete ||
          !freshEval.effectiveExpiresAt ||
          freshEval.isKeychain ||
          freshEval.effectiveExpiresAt.getTime() > nowMs ||
          (freshRaw.status !== "ready" && freshRaw.status !== "expired")
        ) {
          return { proceed: false };
        }
        return {
          proceed: true,
          uid: typeof freshRaw.uid === "string" ? freshRaw.uid.trim() : "",
          echoId: typeof freshRaw.echoId === "string" ? freshRaw.echoId.trim() : "",
          effectiveExpiresIso: freshEval.effectiveExpiresAt.toISOString(),
        };
      });

      if (!lockCheck.proceed) {
        result.skippedProtectedCount++;
        continue;
      }

      // 4. Suppression idempotente des fichiers dans Firebase Storage (`echos/{uid}/{echoId}/` et `echos/{echoId}/`)
      const { uid, echoId } = lockCheck;
      if (echoId && /^[a-zA-Z0-9_-]{4,128}$/.test(echoId)) {
        const prefixes: string[] = [];
        if (uid && /^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
          prefixes.push(`echos/${uid}/${echoId}/`);
        }
        prefixes.push(`echos/${echoId}/`);

        for (const prefix of prefixes) {
          const [files] = await bucket.getFiles({ prefix });
          for (const f of files) {
            // Vérifier une dernière fois les métadonnées propres au fichier Storage avant suppression
            const fileMeta = f.metadata?.metadata ?? {};
            if (fileMeta.productType === "porteClef") {
              continue;
            }
            const fileExpMs = fileMeta.expiresAt ? Date.parse(String(fileMeta.expiresAt)) : Number.NaN;
            if (!Number.isNaN(fileExpMs) && fileExpMs > nowMs) {
              continue;
            }
            await f.delete({ ignoreNotFound: true });
          }
        }
      }

      // 5. Transaction finale : re-vérifier qu'aucun renouvellement n'est intervenu pendant la suppression Storage,
      // puis marquer `status: "expired"` et supprimer `expiresAt` (tout en le conservant dans `expiredAt`)
      // afin que la capsule expirée et purgée ne réapparaisse plus jamais dans la requête indexée `.where("expiresAt", "<=", nowIso)`.
      const finalized = await db.runTransaction(async (tx) => {
        const afterSnap = await tx.get(doc.ref);
        if (!afterSnap.exists) return false;
        const afterRaw = (afterSnap.data() ?? {}) as Record<string, unknown>;
        const afterEval = resolveAuthoritativeExpirationDate(afterRaw);
        if (
          !afterEval.metadataComplete ||
          !afterEval.effectiveExpiresAt ||
          afterEval.isKeychain ||
          afterEval.effectiveExpiresAt.getTime() > nowMs
        ) {
          return false;
        }
        tx.update(doc.ref, {
          status: "expired",
          audioUrl: FieldValue.delete(),
          expiredAt: afterRaw.expiresAt ?? lockCheck.effectiveExpiresIso,
          expiresAt: FieldValue.delete(),
          audioPurgedAt: nowIso,
        });
        return true;
      });

      if (finalized) {
        result.purgedCount++;
      } else {
        result.skippedProtectedCount++;
      }
    } catch (err) {
      result.errorsCount++;
      console.error(`[capsules/cleanup] Erreur sur la capsule ${doc.id}:`, (err as Error).message);
    }
  }

  return result;
}

