import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest } from "../../../../lib/adminAuth";
import { executeAdminTestBypassClaim } from "../../../../lib/adminTestBypass";

export const runtime = "nodejs";

/**
 * POST /api/capsules/[id]/dev-claim
 *
 * Contournement Stripe volontaire réservé EXCLUSIVEMENT au compte administrateur authentifié
 * et uniquement pour ses propres capsules de test (`isTestOrder === true`).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const adminAuth = await verifyAdminRequest(req);
  if (!adminAuth.ok || !adminAuth.uid) {
    return NextResponse.json(
      { error: "Authentification administrateur Firebase requise pour le contournement de test." },
      { status: 403 }
    );
  }

  const { id: capsuleId } = await params;
  try {
    const result = await executeAdminTestBypassClaim({
      capsuleId,
      adminUid: adminAuth.uid,
      adminEmail: adminAuth.email,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = (err as Error).message || "Erreur lors de la validation de la commande de test.";
    const status = msg.includes("introuvable") ? 404 : msg.includes("Accès refusé") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
