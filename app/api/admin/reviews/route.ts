import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest } from "../../../lib/adminAuth";
import { ReviewError, decideReview, getReviewPhoto, listReviewsForAdmin } from "../../../lib/reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await verifyAdminRequest(req)).ok) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur" }, { status: 403 });
  }
  const photoId = req.nextUrl.searchParams.get("photo");
  if (photoId) {
    if (!/^[-_a-zA-Z0-9]{6,128}$/.test(photoId)) return new NextResponse("Not found", { status: 404 });
    const photo = await getReviewPhoto(photoId, false).catch(() => null);
    if (!photo) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(new Uint8Array(photo.data), { headers: { "Content-Type": photo.contentType, "Cache-Control": "private, no-store" } });
  }
  return NextResponse.json({ reviews: await listReviewsForAdmin() });
}

export async function POST(req: NextRequest) {
  if (!(await verifyAdminRequest(req)).ok) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const decision = String(body.decision ?? "");
  if (!/^[-_a-zA-Z0-9]{6,128}$/.test(id) || !["approved", "rejected", "pending", "delete"].includes(decision)) {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }
  try {
    await decideReview(id, decision as "approved" | "rejected" | "pending" | "delete");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
