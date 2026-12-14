import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { ensureGa4Purchase } from "../../../../lib/ga4Server";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessionId = req.nextUrl.searchParams.get("session_id");
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.json({ ok: false }, { status: 400 });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2026-03-25.dahlia" });
  return NextResponse.json({ result: await ensureGa4Purchase(stripe, id, sessionId) });
}
