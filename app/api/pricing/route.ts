import { NextResponse } from "next/server";
import {
  getPublicPricingSnapshot,
  processDueScheduledTransitionsAndQueue,
} from "../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // Exécute et attend (`await`) la vérification des transitions programmées et de la file de reprise
  // afin que Vercel ne coupe jamais l'exécution serverless avant la persistance complète dans Firestore.
  try {
    await processDueScheduledTransitionsAndQueue();
  } catch (err) {
    console.warn("[api/pricing] transition check warning:", (err as Error).message);
  }
  const snapshot = await getPublicPricingSnapshot();
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
