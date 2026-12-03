import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminFirestore } from "../../../lib/firebaseAdmin";
import { validatePromoCodeForOrder } from "../../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Limitation distribuée des tentatives de validation de codes promo par IP (compatible multi-instances Vercel) :
// stockée dans la collection Firestore `rate_limits` (avec fallback mémoire en cas d'erreur réseau transitoire).
// Max 10 tentatives par fenêtre de 60 secondes, et verrouillage de 5 minutes après 8 échecs consécutifs.
interface RateLimitDoc {
  windowStartMs: number;
  windowCount: number;
  consecutiveFailures: number;
  blockedUntilMs: number;
  updatedAt: string;
}

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS_PER_WINDOW = 10;
const MAX_CONSECUTIVE_FAILURES = 8;
const LOCKOUT_MS = 5 * 60_000;
const RATE_COLLECTION = "rate_limits";

const memoryFallback = new Map<string, RateLimitDoc>();

function getClientIpHash(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  const rawIp = xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip") || "local";
  return "promo_" + crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 32);
}

async function checkAndIncrementRateLimit(bucketId: string, now: number): Promise<{ allowed: boolean; retryAfterSec: number }> {
  try {
    const db = getAdminFirestore();
    const ref = db.collection(RATE_COLLECTION).doc(bucketId);
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur: RateLimitDoc = snap.exists
        ? (snap.data() as RateLimitDoc)
        : {
            windowStartMs: now,
            windowCount: 0,
            consecutiveFailures: 0,
            blockedUntilMs: 0,
            updatedAt: new Date(now).toISOString(),
          };

      if (cur.blockedUntilMs > now) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((cur.blockedUntilMs - now) / 1000)),
        };
      }

      const inSameWindow = now - cur.windowStartMs < WINDOW_MS;
      const nextWindowStart = inSameWindow ? cur.windowStartMs : now;
      const nextCount = inSameWindow ? cur.windowCount + 1 : 1;

      if (nextCount > MAX_ATTEMPTS_PER_WINDOW) {
        const blockedUntilMs = now + WINDOW_MS;
        tx.set(ref, {
          ...cur,
          windowStartMs: nextWindowStart,
          windowCount: nextCount,
          blockedUntilMs,
          updatedAt: new Date(now).toISOString(),
        });
        return { allowed: false, retryAfterSec: 60 };
      }

      tx.set(ref, {
        ...cur,
        windowStartMs: nextWindowStart,
        windowCount: nextCount,
        updatedAt: new Date(now).toISOString(),
      });
      return { allowed: true, retryAfterSec: 0 };
    });
  } catch {
    const cur = memoryFallback.get(bucketId) ?? {
      windowStartMs: now,
      windowCount: 0,
      consecutiveFailures: 0,
      blockedUntilMs: 0,
      updatedAt: new Date(now).toISOString(),
    };
    if (cur.blockedUntilMs > now) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((cur.blockedUntilMs - now) / 1000)) };
    }
    const inSameWindow = now - cur.windowStartMs < WINDOW_MS;
    cur.windowStartMs = inSameWindow ? cur.windowStartMs : now;
    cur.windowCount = inSameWindow ? cur.windowCount + 1 : 1;
    if (cur.windowCount > MAX_ATTEMPTS_PER_WINDOW) {
      cur.blockedUntilMs = now + WINDOW_MS;
      memoryFallback.set(bucketId, cur);
      return { allowed: false, retryAfterSec: 60 };
    }
    memoryFallback.set(bucketId, cur);
    return { allowed: true, retryAfterSec: 0 };
  }
}

async function recordValidationOutcome(bucketId: string, valid: boolean, now: number): Promise<void> {
  try {
    const db = getAdminFirestore();
    const ref = db.collection(RATE_COLLECTION).doc(bucketId);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const cur = snap.data() as RateLimitDoc;
      if (valid) {
        tx.update(ref, { consecutiveFailures: 0, updatedAt: new Date(now).toISOString() });
      } else {
        const nextFail = (cur.consecutiveFailures ?? 0) + 1;
        const blockedUntilMs = nextFail >= MAX_CONSECUTIVE_FAILURES ? now + LOCKOUT_MS : cur.blockedUntilMs;
        tx.update(ref, {
          consecutiveFailures: nextFail,
          blockedUntilMs,
          updatedAt: new Date(now).toISOString(),
        });
      }
    });
  } catch {
    const cur = memoryFallback.get(bucketId);
    if (!cur) return;
    if (valid) cur.consecutiveFailures = 0;
    else {
      cur.consecutiveFailures += 1;
      if (cur.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) cur.blockedUntilMs = now + LOCKOUT_MS;
    }
    memoryFallback.set(bucketId, cur);
  }
}

export async function POST(req: NextRequest) {
  const bucketId = getClientIpHash(req);
  const now = Date.now();
  const gate = await checkAndIncrementRateLimit(bucketId, now);

  if (!gate.allowed) {
    return NextResponse.json(
      {
        valid: false,
        error: `Trop de tentatives. Veuillez patienter ${gate.retryAfterSec} s avant de réessayer.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(gate.retryAfterSec) },
      }
    );
  }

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
    await recordValidationOutcome(bucketId, result.valid, Date.now());
    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      { valid: false, error: (err as Error).message || "Erreur de validation" },
      { status: 500 }
    );
  }
}
