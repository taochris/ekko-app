import { NextRequest, NextResponse } from "next/server";
import { getCapsule } from "../../../lib/capsules";

export const runtime = "nodejs";

/**
 * GET /api/capsules/[id]
 * Retourne l'état courant de la capsule (pour le polling côté client).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const capsule = await getCapsule(id);
    if (!capsule) return NextResponse.json({ error: "Capsule introuvable" }, { status: 404 });
    // Ne jamais renvoyer d'URL Google Cloud Storage publique non signée : passer par /api/storage/proxy ou /api/storage/echo
    const safeAudioUrl =
      capsule.status === "expired"
        ? null
        : capsule.echoId
          ? `/api/storage/proxy?echoId=${encodeURIComponent(capsule.echoId)}`
          : capsule.audioUrl ?? null;
    // Ne jamais renvoyer le uploadId ou infos sensibles côté client
    return NextResponse.json({
      id: capsule.id,
      status: capsule.status,
      theme: capsule.theme,
      accentColor: capsule.accentColor,
      storageOption: capsule.storageOption,
      echoId: capsule.echoId ?? null,
      audioUrl: safeAudioUrl,
      expiresAt: capsule.expiresAt ?? null,
      error: capsule.error ?? null,
      uid: capsule.uid,
      productType: capsule.productType ?? "numerique",
      engraveName: capsule.engraveName ?? null,
      engravingFont: capsule.engravingFont ?? null,
      format: capsule.format ?? null,
      nfcEnabled: capsule.nfcEnabled ?? false,
      shippingStatus: capsule.shippingStatus ?? null,
      smartSearchEnabled: capsule.smartSearchEnabled ?? false,
      advancePayment: capsule.advancePayment ?? false,
      manifest: capsule.manifest ?? null,
      bookmarks: capsule.bookmarks ?? [],
    });
  } catch (err) {
    console.error("[capsules/GET]", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
