import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest, verifyCronSecretHeader } from "../../../lib/adminAuth";
import { processDueScheduledTransitionsAndQueue } from "../../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Endpoint appelé automatiquement :
 * - toutes les minutes par Google Cloud Scheduler (niveau gratuit GCP : 3 jobs gratuits/mois) ou GitHub Actions
 * - quotidiennement par Vercel Cron (plan Hobby : 1 exécution/jour)
 * Protégé exclusivement par la variable d'environnement serveur indépendante `CRON_SECRET` (`Authorization: Bearer <CRON_SECRET>`)
 * ou par un jeton Firebase Admin vérifié côté serveur.
 */
export async function GET(req: NextRequest) {
  let authorized = verifyCronSecretHeader(req);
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
      catalogRenewed: result.catalogRenewed,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}
