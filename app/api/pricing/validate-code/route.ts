import { NextRequest, NextResponse } from "next/server";
import { validatePromoCodeForOrder } from "../../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Limitation des tentatives de validation de codes promo par IP (anti-énumération / brute-force) :
// max 10 tentatives par fenêtre glissante de 60 secondes, et verrouillage de 5 minutes après 8 échecs consécutifs.
interface RateBucket {
  timestamps: number[];
  failedCount: number;
  blockedUntilMs: number;
}

const rateBuckets = new Map<string, RateBucket>();
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS_PER_WINDOW = 10;
const MAX_CONSECUTIVE_FAILURES = 8;
const LOCKOUT_MS = 5 * 60_000;

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const now = Date.now();
  const bucket: RateBucket = rateBuckets.get(ip) ?? {
    timestamps: [],
    failedCount: 0,
    blockedUntilMs: 0,
  };

  if (bucket.blockedUntilMs > now) {
    const retryAfterSec = Math.ceil((bucket.blockedUntilMs - now) / 1000);
    return NextResponse.json(
      {
        valid: false,
        error: `Trop de tentatives. Veuillez patienter ${retryAfterSec} s avant de réessayer.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < WINDOW_MS);
  if (bucket.timestamps.length >= MAX_ATTEMPTS_PER_WINDOW) {
    bucket.blockedUntilMs = now + 60_000;
    rateBuckets.set(ip, bucket);
    return NextResponse.json(
      {
        valid: false,
        error: "Trop de tentatives rapprochées. Veuillez patienter une minute.",
      },
      {
        status: 429,
        headers: { "Retry-After": "60" },
      }
    );
  }
  bucket.timestamps.push(now);
  rateBuckets.set(ip, bucket);

  try {
    const body = await req.json();
    const codeRaw = String(body.code ?? "");
    const productType = body.productType === "numerique" ? "numerique" : "porteClef";
    const subtotalCents = Math.max(0, Math.round(Number(body.subtotalCents ?? 0)));
    const result = await validatePromoCodeForOrder({
      codeRaw,
      productType,
      subtotalCents,
    });
    if (!result.valid) {
      bucket.failedCount += 1;
      if (bucket.failedCount >= MAX_CONSECUTIVE_FAILURES) {
        bucket.blockedUntilMs = Date.now() + LOCKOUT_MS;
      }
      rateBuckets.set(ip, bucket);
    } else {
      bucket.failedCount = 0;
      rateBuckets.set(ip, bucket);
    }
    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      { valid: false, error: (err as Error).message || "Erreur de validation" },
      { status: 500 }
    );
  }
}
