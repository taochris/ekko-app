import { NextRequest, NextResponse } from "next/server";
import { getReviewPhoto } from "../../../../lib/reviews";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[-_a-zA-Z0-9]{6,128}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  try {
    const photo = await getReviewPhoto(id, true);
    if (!photo) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(new Uint8Array(photo.data), {
      headers: {
        "Content-Type": photo.contentType,
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("[avis/photo]", e);
    return new NextResponse("Not found", { status: 404 });
  }
}
