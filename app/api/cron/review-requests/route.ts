import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest, verifyCronSecretHeader } from "../../../lib/adminAuth";
import { getAdminFirestore } from "../../../lib/firebaseAdmin";
import { newReviewToken } from "../../../lib/reviews";
import { buildReviewRequestEmail, reviewUrl, sendCustomerMailOnce } from "../../../lib/shipping-notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Envoie la demande d'avis aux clients dont l'expédition date d'au moins 7 jours (reviewRequestDueAt échu).
// Exclut les commandes de test. Chaque demande n'est envoyée qu'une seule fois (réservation Firestore + clé d'idempotence Resend).
// Protégée par Bearer CRON_SECRET (ajouté automatiquement par Vercel Cron) ou par un jeton administrateur.
export async function GET(req: NextRequest) {
  const authorized = verifyCronSecretHeader(req) || (await verifyAdminRequest(req)).ok;
  if (!authorized) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const db = getAdminFirestore();
  const snap = await db.collection("capsules").where("reviewRequestDueAt", "<=", new Date().toISOString()).limit(25).get();

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const doc of snap.docs) {
    const x = doc.data();
    const email = String(x.customerEmail ?? "").trim();
    if (!x.shipped || x.isTestOrder === true || x.reviewRequestSentAt || x.reviewTokenUsedAt || !email) {
      await doc.ref.update({ reviewRequestDueAt: null });
      skipped++;
      continue;
    }
    const token = String(x.reviewToken ?? "") || newReviewToken();
    if (!x.reviewToken) await doc.ref.update({ reviewToken: token });
    try {
      const { result, error } = await sendCustomerMailOnce({
        ref: doc.ref,
        kind: "reviewRequest",
        to: email,
        subject: "Que pensez-vous de votre porte-clé VOSEKKO ?",
        html: () => buildReviewRequestEmail({ name: String(x.shippingName ?? ""), url: reviewUrl(token) }),
        extraOnSent: { reviewRequestDueAt: null },
      });
      if (result === "sent") sent++;
      else if (result === "already_sent") {
        await doc.ref.update({ reviewRequestDueAt: null });
        skipped++;
      } else if (result === "failed") {
        console.error("[cron/review-requests] échec:", doc.id, error);
        failed++;
      } else skipped++;
    } catch (e) {
      console.error("[cron/review-requests] exception:", doc.id, e);
      failed++;
    }
  }
  return NextResponse.json({ ok: true, checked: snap.size, sent, skipped, failed });
}
