import crypto from "node:crypto";
import { getAdminBucket, getAdminFirestore } from "./firebaseAdmin";

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Review {
  id: string;
  capsuleId: string;
  rating: number;
  name: string;
  text: string;
  hasPhoto: boolean;
  status: ReviewStatus;
  createdAt: string;
  decidedAt?: string | null;
}

export interface PublicReview {
  id: string;
  rating: number;
  name: string;
  text: string;
  hasPhoto: boolean;
  createdAt: string;
}

export interface ReviewStats {
  count: number;
  average: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export const REVIEW_NAME_MAX = 40;
export const REVIEW_TEXT_MIN = 10;
export const REVIEW_TEXT_MAX = 1500;
export const REVIEW_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const REVIEW_REQUEST_DELAY_DAYS = 7;

const COLLECTION = "reviews";

export function newReviewToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function isValidReviewToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{20,64}$/.test(token);
}

function toIso(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && v !== null && "toDate" in v && typeof (v as { toDate: () => Date }).toDate === "function") {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  return "";
}

function toReview(id: string, x: Record<string, unknown>): Review {
  return {
    id,
    capsuleId: String(x.capsuleId ?? id),
    rating: Number(x.rating ?? 0),
    name: String(x.name ?? ""),
    text: String(x.text ?? ""),
    hasPhoto: Boolean(x.photoPath),
    status: (x.status as ReviewStatus) ?? "pending",
    createdAt: toIso(x.createdAt),
    decidedAt: x.decidedAt ? toIso(x.decidedAt) : null,
  };
}

function toPublic(r: Review): PublicReview {
  return { id: r.id, rating: r.rating, name: r.name, text: r.text, hasPhoto: r.hasPhoto, createdAt: r.createdAt };
}

export async function getApprovedReviews(limit = 100): Promise<PublicReview[]> {
  try {
    const snap = await getAdminFirestore().collection(COLLECTION).where("status", "==", "approved").get();
    return snap.docs
      .map((d) => toPublic(toReview(d.id, d.data())))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  } catch (e) {
    console.error("[reviews] lecture des avis approuvés:", e);
    return [];
  }
}

export function computeStats(reviews: Pick<PublicReview, "rating">[]): ReviewStats {
  const distribution: ReviewStats["distribution"] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of reviews) {
    const n = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[n]++;
    sum += n;
  }
  return { count: reviews.length, average: reviews.length ? sum / reviews.length : 0, distribution };
}

export async function listReviewsForAdmin(): Promise<Review[]> {
  const snap = await getAdminFirestore().collection(COLLECTION).get();
  return snap.docs.map((d) => toReview(d.id, d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findCapsuleByReviewToken(token: string) {
  const snap = await getAdminFirestore().collection("capsules").where("reviewToken", "==", token).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  const x = doc.data();
  const alreadyReviewed = Boolean(x.reviewTokenUsedAt) || (await getAdminFirestore().collection(COLLECTION).doc(doc.id).get()).exists;
  return {
    capsuleId: doc.id,
    customerName: String(x.shippingName ?? "").trim(),
    alreadyReviewed,
  };
}

function detectImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf[0] === 0xff && buf[1] === 0xd8) return { ext: "jpg", mime: "image/jpeg" };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { ext: "webp", mime: "image/webp" };
  return null;
}

export class ReviewError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function submitReview(input: {
  token: string;
  rating: number;
  name: string;
  text: string;
  photo?: Buffer | null;
}): Promise<void> {
  const { token } = input;
  if (!isValidReviewToken(token)) throw new ReviewError("Lien invalide.", 404);
  const rating = Math.round(input.rating);
  if (!(rating >= 1 && rating <= 5)) throw new ReviewError("Choisissez une note entre 1 et 5 étoiles.");
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, REVIEW_NAME_MAX);
  const text = input.text.replace(/\r\n/g, "\n").trim();
  if (!name) throw new ReviewError("Indiquez votre prénom.");
  if (text.length < REVIEW_TEXT_MIN) throw new ReviewError(`Votre avis doit contenir au moins ${REVIEW_TEXT_MIN} caractères.`);
  if (text.length > REVIEW_TEXT_MAX) throw new ReviewError(`Votre avis est trop long (${REVIEW_TEXT_MAX} caractères maximum).`);

  const invite = await findCapsuleByReviewToken(token);
  if (!invite) throw new ReviewError("Lien invalide ou expiré.", 404);
  if (invite.alreadyReviewed) throw new ReviewError("Vous avez déjà laissé un avis pour cette commande. Merci !", 409);

  let photoPath: string | null = null;
  if (input.photo && input.photo.length > 0) {
    if (input.photo.length > REVIEW_PHOTO_MAX_BYTES) throw new ReviewError("Photo trop lourde (4 Mo maximum).");
    const kind = detectImage(input.photo);
    if (!kind) throw new ReviewError("La photo doit être au format JPEG, PNG ou WebP.");
    photoPath = `reviews/${invite.capsuleId}-${crypto.randomBytes(6).toString("hex")}.${kind.ext}`;
    await getAdminBucket().file(photoPath).save(input.photo, { metadata: { contentType: kind.mime } });
  }

  // Dépôt atomique : le jeton est consommé (reviewTokenUsedAt) dans la même transaction que la création de l'avis.
  // Le marqueur reste sur la commande même si l'avis est supprimé ensuite : le lien ne peut plus jamais resservir.
  const db = getAdminFirestore();
  const capsuleRef = db.collection("capsules").doc(invite.capsuleId);
  const reviewRef = db.collection(COLLECTION).doc(invite.capsuleId);
  try {
    await db.runTransaction(async (tx) => {
      const [capsuleSnap, reviewSnap] = await Promise.all([tx.get(capsuleRef), tx.get(reviewRef)]);
      if (!capsuleSnap.exists || capsuleSnap.data()?.reviewToken !== token) throw new ReviewError("Lien invalide ou expiré.", 404);
      if (capsuleSnap.data()?.reviewTokenUsedAt || reviewSnap.exists) {
        throw new ReviewError("Vous avez déjà laissé un avis pour cette commande. Merci !", 409);
      }
      const now = new Date().toISOString();
      tx.update(capsuleRef, { reviewTokenUsedAt: now, reviewRequestDueAt: null });
      tx.create(reviewRef, {
        capsuleId: invite.capsuleId,
        rating,
        name,
        text,
        photoPath,
        status: "pending",
        createdAt: now,
        decidedAt: null,
      });
    });
  } catch (e) {
    if (photoPath) await getAdminBucket().file(photoPath).delete().catch(() => {});
    throw e;
  }
}

export async function decideReview(id: string, decision: ReviewStatus | "delete"): Promise<void> {
  const ref = getAdminFirestore().collection(COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ReviewError("Avis introuvable.", 404);
  if (decision === "delete") {
    const photoPath = snap.data()?.photoPath;
    if (photoPath) await getAdminBucket().file(String(photoPath)).delete().catch(() => {});
    await ref.delete();
    return;
  }
  await ref.update({ status: decision, decidedAt: new Date().toISOString() });
}

export async function getReviewPhoto(id: string, requireApproved: boolean): Promise<{ data: Buffer; contentType: string } | null> {
  const snap = await getAdminFirestore().collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  const x = snap.data() ?? {};
  if (!x.photoPath || (requireApproved && x.status !== "approved")) return null;
  const file = getAdminBucket().file(String(x.photoPath));
  const [data] = await file.download();
  const [meta] = await file.getMetadata();
  return { data, contentType: String(meta.contentType ?? "image/jpeg") };
}
