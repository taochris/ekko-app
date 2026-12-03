import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest } from "../../../../lib/adminAuth";
import { getCapsule, markCapsulePaid, markCapsulePaidAwaitingSelection, updateCapsule } from "../../../../lib/capsules";
import { sendKeychainOrderEmails } from "../../../../lib/order-emails";

export const runtime = "nodejs";

/**
 * POST /api/capsules/[id]/dev-claim
 *
 * Contournement Stripe volontaire réservé EXCLUSIVEMENT au compte administrateur authentifié
 * (vérification cryptographique du Firebase ID Token via `verifyAdminRequest`).
 * Ne fait jamais confiance à un simple `uid` envoyé dans le body, marque la commande `isTestOrder: true`,
 * l'exclut des statistiques commerciales et ne consomme jamais les coupons promotionnels des clients.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const adminAuth = await verifyAdminRequest(req);
  if (!adminAuth.ok) {
    return NextResponse.json(
      { error: "Authentification administrateur Firebase requise pour le contournement de test." },
      { status: 403 }
    );
  }

  const { id: capsuleId } = await params;
  const capsule = await getCapsule(capsuleId);
  if (!capsule) return NextResponse.json({ error: "Capsule introuvable" }, { status: 404 });

  if (
    capsule.status === "ready" ||
    capsule.status === "processing" ||
    capsule.status === "paid" ||
    capsule.status === "paid_awaiting_selection"
  ) {
    return NextResponse.json({ status: capsule.status, isTestOrder: true });
  }

  await updateCapsule(capsuleId, { isTestOrder: true }).catch(() => {});

  // IMPORTANT : lors d'un test administrateur, on ne consomme JAMAIS les coupons clients (`finalizePromoRedemptionTransaction` non appelé)
  if (capsule.advancePayment) {
    await markCapsulePaidAwaitingSelection(capsuleId, "admin-test-bypass");
    return NextResponse.json({ status: "paid_awaiting_selection", triggered: false, isTestOrder: true });
  }

  try {
    await markCapsulePaid(capsuleId, "admin-test-bypass");
  } catch (err) {
    console.warn("[dev-claim] markPaid warning:", (err as Error).message);
  }

  const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
  fetch(`${origin}/api/capsules/${capsuleId}/process`, {
    method: "POST",
    headers: { "x-internal-trigger": "dev-claim" },
  }).catch((e) => console.error("[dev-claim] trigger process failed:", e));

  if (capsule.productType === "porteClef") {
    const qrUrl = `${origin}/capsule/${capsuleId}`;
    await sendKeychainOrderEmails({
      capsuleId,
      engraveName: capsule.engraveName ?? "",
      format: capsule.format ?? "etiquette-rect",
      qrUrl,
      shippingName: capsule.shippingName || "[TEST ADMIN]",
      shippingAddress: capsule.shippingAddress ?? "",
      customerPhone: capsule.customerPhone ?? "",
      customerEmail: capsule.customerEmail ?? "",
      amount: capsule.billedAmountCents ?? ((capsule.nfcEnabled ? 2790 : 2490) + (capsule.smartSearchEnabled ? 300 : 0)),
      engravingFont: capsule.engravingFont ?? "Georgia, serif",
      nfcEnabled: capsule.nfcEnabled ?? false,
    }).catch((e) => console.error("[dev-claim] sendKeychainOrderEmails:", e));
  }

  return NextResponse.json({ status: "paid", triggered: true, isTestOrder: true });
}
