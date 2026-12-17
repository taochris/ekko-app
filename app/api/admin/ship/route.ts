import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest, verifyAtelierSecretHeader } from "../../../lib/adminAuth";
import { ShipError, shipOrder } from "../../../lib/shipping";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Appelée par l'application Atelier (Bearer ATELIER_SECRET) ou par un administrateur connecté.
// Même traitement que le bouton du panneau d'administration (lib/shipping.ts) : aucun double envoi possible.
export async function POST(req: NextRequest) {
  const authorized = verifyAtelierSecretHeader(req) || (await verifyAdminRequest(req)).ok;
  if (!authorized) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const capsuleId = String(body.capsuleId ?? "").trim();
  if (!/^[-_a-zA-Z0-9]{6,128}$/.test(capsuleId)) {
    return NextResponse.json({ error: "capsuleId invalide" }, { status: 400 });
  }
  try {
    const result = await shipOrder(capsuleId, { trackingNumber: body.trackingNumber, trackingUrl: body.trackingUrl });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof ShipError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
