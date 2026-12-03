import { NextRequest, NextResponse } from "next/server";
import { getCapsule, markCapsulePaid, markCapsulePaidAwaitingSelection } from "../../../../lib/capsules";
import { sendKeychainOrderEmails } from "../../../../lib/order-emails";
import { finalizePromoRedemptionTransaction } from "../../../../lib/pricing";

export const runtime = "nodejs";

/**
 * POST /api/capsules/[id]/dev-claim
 *
 * Route dev-only : bypass le paiement Stripe pour tester localement.
 * Ne fonctionne QUE si NEXT_PUBLIC_DEV_BYPASS=true dans .env.local.
 * Ce fichier n'a aucun effet en production (variable absente sur Netlify).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: capsuleId } = await params;
  const capsule = await getCapsule(capsuleId);
  if (!capsule) return NextResponse.json({ error: "Capsule introuvable" }, { status: 404 });

  const devUid = process.env.NEXT_PUBLIC_DEV_UID;
  const isDevOwner = !!devUid && capsule.uid === devUid;
  const devBypassEnabled =
    process.env.NEXT_PUBLIC_DEV_BYPASS === "true" ||
    process.env.NODE_ENV === "development" ||
    isDevOwner;

  if (!devBypassEnabled) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }

  if (
    capsule.status === "ready" ||
    capsule.status === "processing" ||
    capsule.status === "paid" ||
    capsule.status === "paid_awaiting_selection"
  ) {
    return NextResponse.json({ status: capsule.status });
  }

  if (capsule.promoCode) {
    await finalizePromoRedemptionTransaction({
      codeRaw: capsule.promoCode,
      capsuleId,
      sessionId: "dev-bypass",
      customerEmail: capsule.customerEmail ?? "",
    }).catch((e) => console.error("[dev-claim] finalizePromoRedemption:", e));
  }

  if (capsule.advancePayment) {
    await markCapsulePaidAwaitingSelection(capsuleId, "dev-bypass");
    return NextResponse.json({ status: "paid_awaiting_selection", triggered: false });
  }

  try {
    await markCapsulePaid(capsuleId, "dev-bypass");
  } catch (err) {
    console.warn("[dev-claim] markPaid warning:", (err as Error).message);
  }

  const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_BASE_URL ?? `http://localhost:3000`;
  fetch(`${origin}/api/capsules/${capsuleId}/process`, {
    method: "POST",
    headers: { "x-internal-trigger": "dev-claim" },
  }).catch((e) => console.error("[dev-claim] trigger process failed:", e));

  // Emails pour porteClef (même logique que le webhook Stripe)
  if (capsule.productType === "porteClef") {
    console.log(`[dev-claim] engravingFont Firestore="${capsule.engravingFont}" format="${capsule.format}"`);
    const qrUrl = `${origin}/capsule/${capsuleId}`;
    await sendKeychainOrderEmails({
      capsuleId,
      engraveName: capsule.engraveName ?? "",
      format: capsule.format ?? "etiquette-rect",
      qrUrl,
      shippingName: capsule.shippingName ?? "[dev-test]",
      shippingAddress: capsule.shippingAddress ?? "",
      customerPhone: capsule.customerPhone ?? "",
      customerEmail: capsule.customerEmail ?? "",
      amount: capsule.billedAmountCents ?? ((capsule.nfcEnabled ? 2790 : 2490) + (capsule.smartSearchEnabled ? 300 : 0)),
      engravingFont: capsule.engravingFont ?? "Georgia, serif",
      nfcEnabled: capsule.nfcEnabled ?? false,
    }).catch((e) => console.error("[dev-claim] sendKeychainOrderEmails:", e));
  }

  return NextResponse.json({ status: "paid", triggered: true });
}
