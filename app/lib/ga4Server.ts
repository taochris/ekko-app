import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminFirestore } from "./firebaseAdmin";
import { GA_CURRENCY, GaItem, buildGaItems } from "./ga4Items";

const MEASUREMENT_ID = "G-HSCJ0SY2NK";
const CLAIM_TTL_MS = 30 * 1000;

export function sanitizeGaIdentifiers(input: unknown) {
  const a = (input ?? {}) as { clientId?: unknown; sessionId?: unknown; test?: unknown };
  const clientId = typeof a.clientId === "string" && /^\d{1,12}\.\d{1,12}$/.test(a.clientId) ? a.clientId : undefined;
  const sessionId = typeof a.sessionId === "string" && /^\d{8,12}$/.test(a.sessionId) ? a.sessionId : undefined;
  // Clear identifiers from a previous checkout of the same capsule on refusal.
  return {
    ga4ClientId: clientId ?? null,
    ga4SessionId: clientId && sessionId ? sessionId : null,
    ga4Test: Boolean(clientId && a.test === true),
  };
}

export function buildPurchaseItems(
  session: Stripe.Checkout.Session,
  capsule: Record<string, unknown>,
  lineAmounts: number[] | null
): GaItem[] {
  const meta = session.metadata ?? {};
  const isPorteClef = meta.productType === "porteClef" || capsule.productType === "porteClef";
  const withSmart = meta.smartSearchEnabled === "true" || capsule.smartSearchEnabled === true;
  const total = session.amount_total ?? 0;
  const smartCents = withSmart ? (lineAmounts && lineAmounts.length > 1 ? lineAmounts[1] : 0) : 0;
  const mainCents = lineAmounts && lineAmounts.length > 0 ? lineAmounts[0] : total - smartCents;
  return buildGaItems({
    isPorteClef,
    withNfc: meta.nfcEnabled === "true" || capsule.nfcEnabled === true,
    storage: typeof capsule.storageOption === "number" ? capsule.storageOption : 0,
    withSmartSearch: withSmart,
    mainCents,
    smartCents,
    coupon: meta.promoCode || undefined,
  });
}

export function buildPurchaseBody(
  session: Stripe.Checkout.Session,
  capsule: Record<string, unknown>,
  items: GaItem[]
) {
  const clientId = capsule.ga4ClientId as string;
  const sessionId = capsule.ga4SessionId as string | undefined;
  const isTest = capsule.ga4Test === true || session.livemode === false;
  return {
    client_id: clientId,
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: createHash("sha256").update(session.id).digest("hex"),
          currency: (session.currency ?? GA_CURRENCY).toUpperCase(),
          value: (session.amount_total ?? 0) / 100,
          ...(session.metadata?.promoCode ? { coupon: session.metadata.promoCode } : {}),
          items,
          engagement_time_msec: 100,
          ...(isTest ? { debug_mode: true, traffic_type: "internal" } : {}),
          ...(sessionId ? { session_id: sessionId } : {}),
        },
      },
    ],
  };
}

async function postToGa(body: unknown, debug: boolean): Promise<{ ok: boolean; validation?: unknown }> {
  const secret = process.env.GA4_API_SECRET as string;
  const path = debug ? "debug/mp/collect" : "mp/collect";
  const url = `https://www.google-analytics.com/${path}?measurement_id=${MEASUREMENT_ID}&api_secret=${encodeURIComponent(secret)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
  });
  if (debug) {
    const json = await res.json().catch(() => null);
    return { ok: res.ok, validation: json };
  }
  return { ok: res.ok };
}

/**
 * Envoie l'événement `purchase` GA4 (Measurement Protocol) pour une session Stripe payée.
 * - Idempotent : une transaction Firestore réserve l'envoi pour `session.id` (webhook et claim peuvent l'appeler tous les deux).
 * - Sans consentement (aucun client_id enregistré à la création du paiement) : aucun envoi.
 * - Ne lève jamais d'exception et n'impacte pas le traitement de la commande.
 */
export async function sendGa4PurchaseOnce(
  session: Stripe.Checkout.Session,
  capsuleId: string,
  lineAmounts: number[] | null
): Promise<string> {
  try {
    if (session.payment_status !== "paid") return "skip:not-paid";
    if (!process.env.GA4_API_SECRET) return "skip:no-api-secret";
    const debug = process.env.GA4_MP_DEBUG === "1";
    if (!debug && process.env.VERCEL_ENV !== "production") return "skip:not-production";

    const ref = getAdminFirestore().collection("capsules").doc(capsuleId);
    let capsule: Record<string, unknown> | null = null;
    const claimed = await getAdminFirestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const raw = snap.data() as Record<string, unknown>;
      capsule = raw;
      if (raw.isTestOrder === true || typeof raw.ga4ClientId !== "string") return false;
      const prev = raw.ga4Purchase as { sessionId?: string; status?: string; claimedAtMs?: number } | undefined;
      if (prev?.sessionId === session.id) {
        if (prev.status === "sent") return false;
        if (prev.status === "sending" && Date.now() - (prev.claimedAtMs ?? 0) < CLAIM_TTL_MS) return false;
      }
      if (!debug) tx.update(ref, { ga4Purchase: { sessionId: session.id, status: "sending", claimedAtMs: Date.now() } });
      return true;
    });
    if (!claimed || !capsule) {
      const raw = capsule as Record<string, unknown> | null;
      if (raw && raw.isTestOrder === true) return "skip:test-order";
      if (raw && typeof raw.ga4ClientId !== "string") return "skip:no-consent";
      return "skip:already-sent";
    }

    const cap = capsule as Record<string, unknown>;
    const items = buildPurchaseItems(session, cap, lineAmounts);
    const body = buildPurchaseBody(session, cap, items);
    try {
      const result = await postToGa(body, debug);
      if (debug) {
        console.log("[ga4] debug validation:", JSON.stringify(result.validation));
        return "debug";
      }
      if (!result.ok) throw new Error("GA4 MP HTTP error");
      await ref.update({ ga4Purchase: { sessionId: session.id, status: "sent", sentAtMs: Date.now() } });
      return "sent";
    } catch (err) {
      await ref.update({ ga4Purchase: FieldValue.delete() }).catch(() => {});
      console.error("[ga4] purchase non envoyé:", (err as Error).message);
      return "error";
    }
  } catch (err) {
    console.error("[ga4] purchase erreur:", (err as Error).message);
    return "error";
  }
}

export async function getLineAmounts(stripe: Stripe, sessionId: string): Promise<number[] | null> {
  try {
    const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 10 });
    return items.data.map((i) => i.amount_total);
  } catch {
    return null;
  }
}

/**
 * Filet de sécurité appelé depuis la page de retour Stripe : relance l'envoi si la réservation précédente n'a jamais abouti
 * (processus interrompu avant l'appel à Google). Sans effet si l'achat est déjà marqué `sent`.
 */
export async function ensureGa4Purchase(stripe: Stripe, capsuleId: string, sessionId: string): Promise<string> {
  try {
    const snap = await getAdminFirestore().collection("capsules").doc(capsuleId).get();
    const prev = snap.data()?.ga4Purchase as { sessionId?: string; status?: string } | undefined;
    if (!snap.exists || (prev?.sessionId === sessionId && prev.status === "sent")) return "skip:already-sent";
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.metadata?.capsuleId !== capsuleId) return "skip:mismatch";
    return await sendGa4PurchaseOnce(session, capsuleId, await getLineAmounts(stripe, sessionId));
  } catch {
    return "error";
  }
}
