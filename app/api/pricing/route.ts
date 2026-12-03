import { NextResponse } from "next/server";
import {
  getPublicPricingSnapshot,
  processDueScheduledTransitionsAndQueue,
} from "../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await getPublicPricingSnapshot();
  // Vérifie en tâche de fond (non bloquante) si une promotion programmée vient de commencer ou d'expirer
  // ou si un job de la file de synchronisation est arrivé à échéance
  processDueScheduledTransitionsAndQueue().catch((err) =>
    console.warn("[api/pricing] background transition check:", (err as Error).message)
  );
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
