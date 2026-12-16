import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { Resend } from "resend";
import { getTrustedServerOrigin } from "../../../lib/adminAuth";
import { getCapsule, markCapsulePaid, markCapsulePaidAwaitingSelection, updateCapsule } from "../../../lib/capsules";
import { buildKeychainEmail, buildAdminOrderEmail, generateLightBurnSVG, sendPushover, shortQrUrl } from "../../../lib/order-emails";
import { getLineAmounts, sendGa4PurchaseOnce } from "../../../lib/ga4Server";
import { finalizePromoRedemptionTransaction, releasePromoReservationTransaction } from "../../../lib/pricing";

export const runtime = "nodejs";

function buildConfirmationEmail({ capsuleUrl, capsuleId }: { capsuleUrl: string; capsuleId: string }): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Votre vocapsule VOSEKKO</title>
</head>
<body style="margin:0;padding:0;background:#0d0a0f;font-family:Georgia,'Times New Roman',serif;color:#f0e8d8;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0d0a0f;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#141018;border-radius:20px;border:1px solid rgba(201,169,110,0.15);overflow:hidden;">

          <!-- Header doré -->
          <tr>
            <td style="background:linear-gradient(135deg,rgba(201,169,110,0.12),rgba(201,169,110,0.05));padding:36px 40px 28px;border-bottom:1px solid rgba(201,169,110,0.12);text-align:center;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.3em;text-transform:uppercase;color:#c9a96e;">VOSEKKO</p>
              <h1 style="margin:0;font-size:22px;font-weight:300;color:#f0e8d8;line-height:1.4;">Votre vocapsule est en cours de création</h1>
            </td>
          </tr>

          <!-- Corps -->
          <tr>
            <td style="padding:36px 40px;">

              <p style="margin:0 0 20px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">
                Merci pour votre commande. 🎧
              </p>

              <p style="margin:0 0 20px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">
                Nous avons bien reçu votre paiement et la création de votre vocapsule a démarré immédiatement.
                Dans quelques instants, vos voix seront réunies en une seule vocapsule.
              </p>

              <!-- Bloc capsule -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:rgba(201,169,110,0.06);border:1px solid rgba(201,169,110,0.2);border-radius:14px;margin:28px 0;">
                <tr>
                  <td style="padding:22px 24px;">
                    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;">Votre vocapsule</p>
                    <p style="margin:0 0 18px;font-size:13px;color:rgba(240,232,216,0.45);font-family:ui-monospace,monospace;">${capsuleId}</p>
                    <a href="${capsuleUrl}" style="display:inline-block;padding:12px 28px;border-radius:50px;background:linear-gradient(135deg,rgba(201,169,110,0.4),rgba(201,169,110,0.6));border:1px solid rgba(201,169,110,0.5);color:#f0e8d8;font-size:14px;text-decoration:none;letter-spacing:0.05em;">
                      Accéder à ma vocapsule →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 20px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">
                Une fois la création terminée, vous pourrez télécharger votre fichier MP3 et accéder à votre QR code personnel.
              </p>

              <p style="margin:0 0 8px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">
                Si vous avez des questions, contactez-nous à{' '}
                <a href="mailto:vosekko@outlook.com" style="color:#c9a96e;text-decoration:underline;">vosekko@outlook.com</a>.
              </p>

              <p style="margin:32px 0 0;font-size:14px;color:rgba(240,232,216,0.5);font-style:italic;line-height:1.7;">
                Merci de nous avoir confié vos voix.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 40px 28px;border-top:1px solid rgba(255,255,255,0.06);text-align:center;">
              <p style="margin:0;font-size:11px;color:rgba(240,232,216,0.25);">
                © VOSEKKO · <a href="https://vosekko.com" style="color:rgba(240,232,216,0.35);text-decoration:none;">vosekko.com</a> ·
                <a href="https://vosekko.com/cgv" style="color:rgba(240,232,216,0.35);text-decoration:none;">CGV</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Webhook Stripe.
 * - Vérifie la signature
 * - Sur checkout.session.completed : marque la capsule "paid" et déclenche la fusion (fire-and-forget)
 * - Idempotent : si la capsule n'est pas en "pending", on ignore
 *
 * Config Stripe :
 * - Dashboard Stripe > Developers > Webhooks > Add endpoint
 * - URL : https://<votre-domaine>/api/stripe/webhook
 * - Events : checkout.session.completed
 * - Copier le "signing secret" dans la variable d'env STRIPE_WEBHOOK_SECRET
 */
export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: "2026-03-25.dahlia",
  });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe/webhook] STRIPE_WEBHOOK_SECRET manquant");
    return NextResponse.json({ error: "Webhook non configuré" }, { status: 500 });
  }

  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Signature manquante" }, { status: 400 });

  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err) {
    console.error("[stripe/webhook] signature invalide:", (err as Error).message);
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const capsuleId = session.metadata?.capsuleId;
    const customerEmail = session.metadata?.customerEmail || session.customer_details?.email || "";

    if (!capsuleId) {
      console.error("[stripe/webhook] capsuleId absent du metadata");
      return NextResponse.json({ received: true });
    }

    // Vérifier explicitement que le paiement Stripe est bien réglé (`payment_status === "paid"`)
    // avant de valider la commande ou de consommer définitivement un coupon promotionnel.
    if (session.payment_status !== "paid") {
      console.warn(
        `[stripe/webhook] checkout.session.completed reçu avec payment_status="${session.payment_status}" (non payé) pour capsule ${capsuleId}`
      );
      return NextResponse.json({ received: true, awaitingPayment: true });
    }

    await sendGa4PurchaseOnce(session, capsuleId, await getLineAmounts(stripe, session.id));

    const isPorteClef = session.metadata?.productType === "porteClef";
    const origin = getTrustedServerOrigin();

    // ── Adresse & téléphone Stripe ──
    type ShippingDetails = { name?: string; address?: { line1?: string; line2?: string; postal_code?: string; city?: string; country?: string } };
    const sessionAny = session as unknown as Record<string, unknown>;
    const collected = sessionAny.collected_information as { shipping_details?: ShippingDetails } | null | undefined;
    const shipping = (collected?.shipping_details ?? sessionAny.shipping_details ?? sessionAny.shipping ?? null) as ShippingDetails | null;
    const shippingName    = shipping?.name ?? session.customer_details?.name ?? "";
    const shippingAddr    = shipping?.address;
    const shippingAddress = shippingAddr
      ? [shippingAddr.line1, shippingAddr.line2, `${shippingAddr.postal_code} ${shippingAddr.city}`, shippingAddr.country]
          .filter(Boolean).join(", ")
      : "";
    const customerPhone = session.customer_details?.phone ?? "";

    try {
      const existingCapsule = await getCapsule(capsuleId);
      const promoCode = session.metadata?.promoCode || existingCapsule?.promoCode;

      // Consommer de façon idempotente la réservation du coupon.
      // Ne JAMAIS masquer une erreur de persistance : si la transaction échoue, renvoyer HTTP 500 pour que Stripe relance automatiquement le webhook.
      if (promoCode) {
        await finalizePromoRedemptionTransaction({
          codeRaw: promoCode,
          capsuleId,
          sessionId: session.id,
          customerEmail,
        });
      }

      if (existingCapsule && existingCapsule.status !== "pending") {
        // Idempotence : déjà traitée par claim ou un webhook précédent
        return NextResponse.json({ received: true, idempotent: true });
      }

      const isAdvancePayment =
        session.metadata?.advancePayment === "true" || existingCapsule?.advancePayment === true;

      if (isAdvancePayment) {
        await markCapsulePaidAwaitingSelection(capsuleId, session.id);
        if (isPorteClef && (shippingAddress || customerPhone)) {
          await updateCapsule(capsuleId, {
            shippingName,
            shippingAddress,
            customerPhone,
            shippingStatus: "pending", // La gravure ne démarrera qu'après validation finale de la sélection
          });
        }
        console.log("[stripe/webhook] capsule marquée paid_awaiting_selection:", capsuleId);

        if (process.env.RESEND_API_KEY && customerEmail) {
          const resend = new Resend(process.env.RESEND_API_KEY);
          const resumeUrl = `${origin}/capsule/${capsuleId}?mode=select`;
          resend.emails.send({
            from: "VOSEKKO <ekko@vosekko.com>",
            replyTo: "vosekko@outlook.com",
            to: customerEmail,
            subject: "Paiement confirmé · Sélectionnez vos souvenirs intelligents VOSEKKO ✦",
            html: buildConfirmationEmail({ capsuleUrl: resumeUrl, capsuleId }),
          }).catch((e: unknown) => console.error("[webhook] email advancePayment:", e));
        }

        // Ne PAS lancer /process ni envoyer le SVG LightBurn tant que l'utilisateur n'a pas validé sa sélection
        return NextResponse.json({ received: true, awaitingSelection: true });
      }

      await markCapsulePaid(capsuleId, session.id);

      // Sauvegarder adresse + téléphone en Firestore (pour porteClef)
      if (isPorteClef && (shippingAddress || customerPhone)) {
        await updateCapsule(capsuleId, {
          shippingName,
          shippingAddress,
          customerPhone,
          shippingStatus: "to_engrave",
        });
      }

      console.log("[stripe/webhook] capsule marquée paid:", capsuleId, isPorteClef ? "(porteClef)" : "(numérique)");

      if (process.env.RESEND_API_KEY) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const adminEmail = process.env.ADMIN_EMAIL ?? "vosekko@outlook.com";
        const engraveName    = session.metadata?.engraveName ?? "";
        const format        = session.metadata?.format ?? "etiquette-rect";
        const engravingFont = session.metadata?.engravingFont ?? "Georgia, serif";
        const nfcEnabled   = session.metadata?.nfcEnabled === "true";
        const smartSearchEnabled = session.metadata?.smartSearchEnabled === "true";
        const qrUrl       = shortQrUrl(capsuleId);
        const amount      = session.amount_total ?? existingCapsule?.billedAmountCents ?? ((nfcEnabled ? 2790 : 2490) + (smartSearchEnabled ? 300 : 0));

        if (isPorteClef) {
          // ── Email client porte-clé ──
          if (customerEmail) {
            resend.emails.send({
              from: "VOSEKKO <ekko@vosekko.com>",
              replyTo: "vosekko@outlook.com",
              to: customerEmail,
              subject: "Votre porte-clé VOSEKKO est en cours de fabrication ✦",
              html: buildKeychainEmail({ capsuleId, engraveName, format, shippingName, nfcEnabled, smartSearchEnabled, amountCents: amount }),
            }).catch((e: unknown) => console.error("[webhook] email client porteClef:", e));
          }

          // ── SVG LightBurn + email admin ──
          generateLightBurnSVG(capsuleId, engraveName, format, qrUrl, engravingFont).then((svg) => {
            resend.emails.send({
              from: "VOSEKKO <ekko@vosekko.com>",
              to: adminEmail,
              subject: `🔑 Nouvelle commande porte-clé — ${engraveName.toUpperCase()}`,
              html: buildAdminOrderEmail({ capsuleId, engraveName, format, qrUrl, shippingName, shippingAddress, customerPhone, customerEmail, amount, engravingFont, nfcEnabled }),
              attachments: [{
                filename: `lightburn-${engraveName.toLowerCase()}-${capsuleId.slice(0, 8)}.svg`,
                content: Buffer.from(svg),
              }],
            }).catch((e: unknown) => console.error("[webhook] email admin porteClef:", e));

            // ── Notification Pushover ──
            sendPushover(
              "🔑 Nouvelle commande VOSEKKO",
              `Prénom : ${engraveName}\nFormat : ${format}\nNFC au dos : ${nfcEnabled ? "oui" : "non"}\nClient : ${shippingName}\n${shippingAddress}`
            ).catch((e) => console.error("[webhook] pushover:", e));
          }).catch((e) => console.error("[webhook] generateLightBurnSVG:", e));

        } else {
          // ── Email client numérique ──
          if (customerEmail) {
            const capsuleUrl = `${origin}/capsule/${capsuleId}`;
            resend.emails.send({
              from: "VOSEKKO <ekko@vosekko.com>",
              replyTo: "vosekko@outlook.com",
              to: customerEmail,
              subject: "Votre vocapsule VOSEKKO est en cours de création ✦",
              html: buildConfirmationEmail({ capsuleUrl, capsuleId }),
            }).catch((e: unknown) => console.error("[webhook] email client numérique:", e));
          }
        }
      }

      // ── Déclencher le processing audio (toujours, porte-clé ou numérique) ──
      fetch(`${origin}/api/capsules/${capsuleId}/process`, {
        method: "POST",
        headers: { "x-internal-trigger": "stripe-webhook" },
      }).catch((e) => console.error("[stripe/webhook] trigger process failed:", e));

    } catch (err) {
      console.error("[stripe/webhook] error:", err);
      return NextResponse.json(
        { error: (err as Error).message || "Erreur serveur webhook" },
        { status: 500 }
      );
    }
  }

  // Paiement différé confirmé par Stripe : seul l'événement GA4 `purchase` est géré ici (les paiements du site sont uniquement par carte).
  if (event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;
    const capsuleId = session.metadata?.capsuleId;
    if (capsuleId) await sendGa4PurchaseOnce(session, capsuleId, await getLineAmounts(stripe, session.id));
  }

  // Libération automatique d'un coupon réservé lorsque le client abandonne sa session Stripe Checkout
  // (vérifie d'abord que la session n'est pas marquée payée par un webhook retardé hors ordre)
  if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const capsuleId = session.metadata?.capsuleId;
    const promoCode = session.metadata?.promoCode;
    if (capsuleId && promoCode && session.payment_status !== "paid") {
      try {
        await releasePromoReservationTransaction({
          codeRaw: promoCode,
          capsuleId,
          sessionId: session.id,
        });
      } catch (err) {
        console.error("[stripe/webhook] releasePromoReservation error:", err);
        return NextResponse.json({ error: (err as Error).message }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ received: true });
}
