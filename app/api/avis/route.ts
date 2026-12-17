import { NextRequest, NextResponse } from "next/server";
import { ReviewError, submitReview } from "../../lib/reviews";
import { sendTelegramOrderAlert } from "../../lib/order-emails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const photo = form.get("photo");
    const photoBuf = photo instanceof File && photo.size > 0 ? Buffer.from(await photo.arrayBuffer()) : null;
    await submitReview({
      token: String(form.get("token") ?? ""),
      rating: Number(form.get("rating")),
      name: String(form.get("name") ?? ""),
      text: String(form.get("text") ?? ""),
      photo: photoBuf,
    });
    sendTelegramOrderAlert("⭐ Nouvel avis client à valider : https://vosekko.com/compte").catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[avis] POST:", e);
    return NextResponse.json({ error: "Une erreur est survenue. Réessayez dans un instant." }, { status: 500 });
  }
}
