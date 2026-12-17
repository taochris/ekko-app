import { getAdminFirestore } from "./firebaseAdmin";
import { REVIEW_REQUEST_DELAY_DAYS, newReviewToken } from "./reviews";
import { buildShippedEmail, safeTrackingUrl, sendCustomerMailOnce, type SendOnceResult } from "./shipping-notifications";

export class ShipError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface ShipResult {
  alreadyShipped: boolean;
  mail: SendOnceResult | "no_email";
  mailError?: string;
}

/**
 * Traitement unique d'une expédition, partagé par l'application Atelier et le panneau d'administration :
 * marquage atomique (transaction), puis mail client envoyé une seule fois (réservation + clé d'idempotence).
 * Appeler plusieurs fois (ou depuis les deux interfaces) n'envoie jamais deux mails.
 */
export async function shipOrder(capsuleId: string, opts: { trackingNumber?: unknown; trackingUrl?: unknown } = {}): Promise<ShipResult> {
  const trackingNumber = String(opts.trackingNumber ?? "").trim().slice(0, 60);
  const trackingUrl = safeTrackingUrl(opts.trackingUrl);
  const ref = getAdminFirestore().collection("capsules").doc(capsuleId);

  const state = await ref.firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ShipError("Commande introuvable", 404);
    const x = snap.data() ?? {};
    if (x.productType !== "porteClef") throw new ShipError("Cette commande n'est pas un porte-clé");
    if (!["paid", "ready", "processing"].includes(String(x.status ?? ""))) {
      throw new ShipError(`Commande non payée ou non finalisée (statut : ${x.status ?? "inconnu"})`, 409);
    }
    const alreadyShipped = Boolean(x.shipped);
    if (!alreadyShipped) {
      const now = new Date();
      const wantsReview = !x.isTestOrder && !x.reviewRequestSentAt;
      tx.update(ref, {
        shipped: true,
        shippedAt: now.toISOString(),
        shippingStatus: "shipped",
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(trackingUrl ? { trackingUrl } : {}),
        reviewToken: x.reviewToken ?? newReviewToken(),
        reviewRequestDueAt: wantsReview ? new Date(now.getTime() + REVIEW_REQUEST_DELAY_DAYS * 24 * 3600 * 1000).toISOString() : null,
      });
    }
    return {
      alreadyShipped,
      email: String(x.customerEmail ?? "").trim(),
      name: String(x.shippingName ?? ""),
      trackingNumber: trackingNumber || String(x.trackingNumber ?? ""),
      trackingUrl: trackingUrl || String(x.trackingUrl ?? ""),
    };
  });

  if (!state.email) return { alreadyShipped: state.alreadyShipped, mail: "no_email" };
  const { result, error } = await sendCustomerMailOnce({
    ref,
    kind: "shippedEmail",
    to: state.email,
    subject: "Votre porte-clé VOSEKKO est expédié ✦",
    html: () => buildShippedEmail({ name: state.name, trackingNumber: state.trackingNumber, trackingUrl: state.trackingUrl }),
  }).catch((e) => ({ result: "failed" as const, error: e instanceof Error ? e.message : String(e) }));
  if (result === "failed") console.error("[shipping] mail d'expédition échoué:", capsuleId, error);
  return { alreadyShipped: state.alreadyShipped, mail: result, ...(error ? { mailError: error.slice(0, 200) } : {}) };
}

/** Annule le statut expédié (le mail déjà envoyé n'est jamais renvoyé) et annule la demande d'avis non encore envoyée. */
export async function unshipOrder(capsuleId: string): Promise<void> {
  const ref = getAdminFirestore().collection("capsules").doc(capsuleId);
  if (!(await ref.get()).exists) throw new ShipError("Commande introuvable", 404);
  await ref.update({ shipped: false, shippedAt: null, shippingStatus: "to_engrave", reviewRequestDueAt: null });
}
