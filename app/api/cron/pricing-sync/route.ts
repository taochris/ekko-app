import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getExpectedCronSecret, verifyAdminRequest } from "../../../lib/adminAuth";
import { processDueScheduledTransitionsAndQueue } from "../../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Endpoint appelé automatiquement :
 * - toutes les minutes par Google Cloud Scheduler (niveau gratuit GCP : 3 jobs gratuits/mois) ou GitHub Actions
 * - quotidiennement par Vercel Cron (plan Hobby : 1 exécution/jour)
 * Protégé de façon obligatoire par secret Bearer serveur (`CRON_SECRET` ou jeton HMAC dérivé de la clé privée serveur) ou par un jeton Firebase Admin.
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const expectedSecret = getExpectedCronSecret();

  let authorized = false;
  if (bearer && expectedSecret && bearer.length === expectedSecret.length) {
    try {
      authorized = crypto.timingSafeEqual(Buffer.from(bearer), Buffer.from(expectedSecret));
    } catch {
      authorized = false;
    }
  }
  if (!authorized && process.env.CRON_SECRET && bearer === process.env.CRON_SECRET) {
    authorized = true;
  }
  if (!authorized) {
    const adminCheck = await verifyAdminRequest(req);
    authorized = adminCheck.ok;
  }

  if (!authorized) {
    return NextResponse.json(
      { error: "Authentification serveur requise (Bearer CRON_SECRET)" },
      { status: 401 }
    );
  }

  try {
    const result = await processDueScheduledTransitionsAndQueue();
    return NextResponse.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      transitionDetected: result.transitionDetected,
      retriedJobs: result.retriedJobs,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}
