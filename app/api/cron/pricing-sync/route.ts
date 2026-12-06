import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest, verifyCronSecretHeader } from "../../../lib/adminAuth";
import { cleanupExpiredAudioFilesBatch, ExpiredAudioCleanupResult } from "../../../lib/capsules";
import { processDueScheduledTransitionsAndQueue } from "../../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Endpoint appelé automatiquement toutes les 6 heures par Google Cloud Scheduler (Europe/Paris).
// Exécute :
// 1. La synchronisation des promotions programmées avec Google Merchant, la reprise des jobs en file,
//    le renouvellement des références produits Google Merchant et la réconciliation des réservations de coupons Stripe.
// 2. Le nettoyage automatique par lots limités des fichiers audio expirés (isolé dans son propre bloc try/catch
//    afin qu'aucune erreur de nettoyage audio ne puisse jamais empêcher ou faire échouer la synchronisation Google Merchant).
// Protégé exclusivement par la variable d'environnement serveur indépendante `CRON_SECRET` (`Authorization: Bearer <CRON_SECRET>`)
// ou par un jeton Firebase Admin vérifié côté serveur.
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

    let audioCleanup: (ExpiredAudioCleanupResult & { error?: string }) | null = null;
    try {
      audioCleanup = await cleanupExpiredAudioFilesBatch({ batchSize: 25 });
    } catch (cleanupErr) {
      console.error("[cron/pricing-sync] Erreur isolée du nettoyage audio:", cleanupErr);
      audioCleanup = {
        checkedCount: 0,
        purgedCount: 0,
        repairedKeychainCount: 0,
        skippedProtectedCount: 0,
        errorsCount: 1,
        error: (cleanupErr as Error).message,
      };
    }

    return NextResponse.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      transitionDetected: result.transitionDetected,
      retriedJobs: result.retriedJobs,
      catalogRenewed: result.catalogRenewed,
      audioCleanup,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}
