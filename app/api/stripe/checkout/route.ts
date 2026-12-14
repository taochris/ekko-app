import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getTrustedServerOrigin, verifyAdminRequest } from "../../../lib/adminAuth";
import { executeAdminTestBypassClaim } from "../../../lib/adminTestBypass";
import { createCapsule, updateCapsule } from "../../../lib/capsules";
import {
  attachSessionToPromoReservation,
  getPublicPricingSnapshotStrict,
  releasePromoReservationTransaction,
  reservePromoCodeTransaction,
  validatePromoCodeForOrder,
} from "../../../lib/pricing";
import { splitOrderLineAmounts } from "../../../lib/pricingTypes";
import { sanitizeGaIdentifiers } from "../../../lib/ga4Server";
import { GA_CURRENCY, buildGaItems } from "../../../lib/ga4Items";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const {
      theme,
      uploadId,
      storage,
      storageLabel,
      uid,
      accentColor,
      email,
      devBypass,
      product,
      engraveName,
      engravingFont,
      format,
      material,
      nfcEnabled,
      smartSearchEnabled,
      advancePayment,
      manifest,
      promoCode,
      expectedTotalCents,
      analytics,
    } = await req.json();

    const origin = getTrustedServerOrigin();
    const isPorteClef = product === "porteClef";
    const withNfc = isPorteClef && nfcEnabled === true;
    const withSmartSearch = smartSearchEnabled === true;
    const isAdvancePayment = advancePayment === true && withSmartSearch;
    const validStorage = storage === 100 ? 100 : storage === 200 ? 200 : 0;
    const safeUploadId = typeof uploadId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(uploadId) ? uploadId : "";
    const safeEngraveName = typeof engraveName === "string" ? engraveName.trim().slice(0, 20) : "";

    // 0. Lire les tarifs effectifs côté serveur depuis Firestore en mode strict :
    // si Firestore est indisponible pendant un paiement, refuser la transaction (HTTP 503) plutôt que de facturer un tarif par défaut potentiellement erroné.
    let pricingSnapshot;
    try {
      pricingSnapshot = await getPublicPricingSnapshotStrict();
    } catch (err) {
      console.error("[checkout] Firestore indisponible pour la lecture des tarifs:", err);
      return NextResponse.json(
        {
          error:
            "Le service de tarification est temporairement indisponible. Veuillez réessayer dans quelques secondes.",
        },
        { status: 503 }
      );
    }

    const baseProductCents = isPorteClef
      ? withNfc
        ? pricingSnapshot.skus.porte_clef_nfc.effectivePriceCents
        : pricingSnapshot.skus.porte_clef_qr.effectivePriceCents
      : validStorage === 100
        ? pricingSnapshot.skus.numerique_1an.effectivePriceCents
        : validStorage === 200
          ? pricingSnapshot.skus.numerique_2ans.effectivePriceCents
          : pricingSnapshot.skus.numerique_7j.effectivePriceCents;
    const smartOptionCents = withSmartSearch
      ? pricingSnapshot.skus.option_smart.effectivePriceCents
      : 0;
    const subtotalCents = baseProductCents + smartOptionCents;

    // 0b. Vérifier si la requête demande le contournement administrateur :
    // exige impérativement un Firebase ID Token administrateur vérifié côté serveur (`verifyAdminRequest`).
    // Ne fait jamais confiance au seul champ `uid` du body.
    let isVerifiedAdminBypass = false;
    let verifiedAdminUid = "";
    let verifiedAdminEmail = "";
    if (devBypass === true) {
      const adminCheck = await verifyAdminRequest(req);
      if (!adminCheck.ok || !adminCheck.uid) {
        return NextResponse.json(
          {
            error:
              "Authentification administrateur Firebase valide requise pour utiliser le mode test sans paiement.",
          },
          { status: 403 }
        );
      }
      isVerifiedAdminBypass = true;
      verifiedAdminUid = adminCheck.uid;
      verifiedAdminEmail = adminCheck.email ?? "";
    }

    // 1. Si un code promo est fourni lors d'un test administrateur, le valider en lecture seule SANS réserver ni consommer le coupon client
    let previewDiscountCents = 0;
    let appliedCode = "";
    if (typeof promoCode === "string" && promoCode.trim() && isVerifiedAdminBypass) {
      const checkPromo = await validatePromoCodeForOrder({
        codeRaw: promoCode,
        productType: isPorteClef ? "porteClef" : "numerique",
        subtotalCents,
      });
      if (!checkPromo.valid) {
        return NextResponse.json({ error: checkPromo.error || "Code promotionnel invalide." }, { status: 400 });
      }
      previewDiscountCents = checkPromo.discountCents;
      appliedCode = checkPromo.code;
    }

    // 2. Créer la capsule Firestore en statut "pending"
    const capsuleId = await createCapsule({
      uid: isVerifiedAdminBypass ? verifiedAdminUid : uid || "anonymous",
      theme: theme || "deuil",
      accentColor: accentColor || "#c9a96e",
      storageOption: isPorteClef ? 200 : validStorage,
      uploadId: safeUploadId,
      productType: isPorteClef ? "porteClef" : "numerique",
      smartSearchEnabled: withSmartSearch,
      advancePayment: isAdvancePayment,
      ...(manifest ? { manifest } : {}),
      ...(isPorteClef
        ? {
            engraveName: safeEngraveName,
            format,
            material: material || "bois",
            engravingFont: engravingFont || "Georgia, serif",
            nfcEnabled: withNfc,
          }
        : {}),
      customerEmail: email || "",
    });

    // 3. Pour un client réel : réserver temporairement le coupon de façon transactionnelle
    let discountCents = previewDiscountCents;
    let couponReserved = false;
    if (typeof promoCode === "string" && promoCode.trim() && !isVerifiedAdminBypass) {
      try {
        const promoRes = await reservePromoCodeTransaction({
          codeRaw: promoCode,
          productType: isPorteClef ? "porteClef" : "numerique",
          subtotalCents,
          capsuleId,
          customerEmail: email || "",
        });
        discountCents = promoRes.discountCents;
        appliedCode = promoRes.code;
        couponReserved = true;
      } catch (promoErr) {
        return NextResponse.json(
          { error: (promoErr as Error).message || "Code promotionnel invalide." },
          { status: 400 }
        );
      }
    }

    const { mainLineCents, smartLineCents, finalTotalCents } = splitOrderLineAmounts(
      baseProductCents,
      smartOptionCents,
      discountCents
    );

    // 4. Garantir une cohérence stricte entre le prix présenté au client et celui facturé par Stripe.
    // Si un écart est détecté (HTTP 409), libérer IMMÉDIATEMENT la réservation du coupon.
    if (
      typeof expectedTotalCents === "number" &&
      Number.isFinite(expectedTotalCents) &&
      Math.round(expectedTotalCents) !== finalTotalCents
    ) {
      if (couponReserved && appliedCode) {
        await releasePromoReservationTransaction({ codeRaw: appliedCode, capsuleId }).catch(() => {});
      }
      return NextResponse.json(
        {
          error:
            "Le tarif ou la promotion vient d'être mis à jour. Veuillez vérifier le nouveau montant affiché avant de valider.",
          updatedTotalCents: finalTotalCents,
        },
        { status: 409 }
      );
    }

    await updateCapsule(capsuleId, {
      billedAmountCents: finalTotalCents,
      ...sanitizeGaIdentifiers(analytics),
      ...(isVerifiedAdminBypass ? { isTestOrder: true } : {}),
      ...(appliedCode ? { promoCode: appliedCode, discountCents } : {}),
    } as Record<string, unknown>);

    // 5. Contournement Stripe pour l'administrateur authentifié :
    // appelle directement la fonction serveur partagée `executeAdminTestBypassClaim` (aucun appel HTTP interne ni en-tête navigateur),
    // vérifie le succès effectif de la persistance avant de répondre, et ne consomme jamais les coupons clients.
    if (isVerifiedAdminBypass) {
      const bypassResult = await executeAdminTestBypassClaim({
        capsuleId,
        adminUid: verifiedAdminUid,
        adminEmail: verifiedAdminEmail,
      });
      return NextResponse.json({
        capsuleId,
        isTestOrder: true,
        status: bypassResult.status,
      });
    }

    // 6. Création de la session Stripe Checkout avec égalité stricte `sum(lineItems) === finalTotalCents`
    // et libération immédiate du coupon si l'appel Stripe échoue.
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2026-03-25.dahlia",
    });

    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = isPorteClef
      ? {
          price_data: {
            currency: "eur",
            unit_amount: mainLineCents,
            product_data: {
              name: "Porte-clé VOSEKKO en bois gravé",
              description:
                "Porte-clé bois gravé au laser · QR code unique" +
                (withNfc ? " · Puce NFC autocollante au dos" : "") +
                (engraveName ? ` · Gravure « ${engraveName} »` : "") +
                (appliedCode ? ` · Code ${appliedCode}` : "") +
                " · Anneau inox · Expédition gratuite",
            },
          },
          quantity: 1,
        }
      : {
          price_data: {
            currency: "eur",
            unit_amount: mainLineCents,
            product_data: {
              name: "Vocapsule VOSEKKO — Accès complet" + (storageLabel ? ` + ${storageLabel}` : ""),
              description:
                "Assemblage de vos voix · Téléchargement audio · QR code" +
                (storageLabel ? ` · Conservation ${storageLabel}` : "") +
                (appliedCode ? ` · Code ${appliedCode}` : ""),
            },
          },
          quantity: 1,
        };

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [lineItem];
    if (withSmartSearch && smartLineCents > 0) {
      lineItems.push({
        price_data: {
          currency: "eur",
          unit_amount: smartLineCents,
          product_data: {
            name: "Option Souvenirs intelligents",
            description:
              "Recherche intelligente par le sens (EmbeddingGemma 2) · Marque-pages personnalisés dans le lecteur",
          },
        },
        quantity: 1,
      });
    }

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        line_items: lineItems,
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        metadata: {
          capsuleId,
          customerEmail: email || "",
          productType: isPorteClef ? "porteClef" : "numerique",
          smartSearchEnabled: String(withSmartSearch),
          advancePayment: String(isAdvancePayment),
          billedAmountCents: String(finalTotalCents),
          ...(appliedCode ? { promoCode: appliedCode, discountCents: String(discountCents) } : {}),
          ...(isPorteClef
            ? {
                engraveName: safeEngraveName || "",
                format: format || "",
                engravingFont: engravingFont || "Georgia, serif",
                nfcEnabled: String(withNfc),
              }
            : {}),
        },
        ...(isPorteClef
          ? {
              shipping_address_collection: { allowed_countries: ["FR", "BE", "CH", "LU", "MC"] },
              phone_number_collection: { enabled: true },
            }
          : {}),
        ...(email ? { customer_email: email } : {}),
        ...(email ? { payment_intent_data: { receipt_email: email } } : {}),
        success_url: isAdvancePayment
          ? `${origin}/capsule/${capsuleId}?session_id={CHECKOUT_SESSION_ID}&mode=select`
          : `${origin}/capsule/${capsuleId}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: isPorteClef
          ? `${origin}/theme-porteClef/${theme ?? "deuil"}?payment=cancel`
          : `${origin}/theme/${theme ?? "deuil"}?payment=cancel`,
        locale: "fr",
      });
    } catch (stripeErr) {
      if (couponReserved && appliedCode) {
        await releasePromoReservationTransaction({ codeRaw: appliedCode, capsuleId }).catch(() => {});
      }
      throw stripeErr;
    }

    // 7. Associer la réservation du coupon et la capsule au véritable identifiant de session Stripe (`session.id`).
    // Si l'association échoue (ex: panne Firestore), annuler immédiatement la session Stripe et libérer la réservation pour ne jamais laisser un état incohérent.
    try {
      await updateCapsule(capsuleId, { sessionId: session.id });
      if (couponReserved && appliedCode) {
        await attachSessionToPromoReservation({
          codeRaw: appliedCode,
          capsuleId,
          sessionId: session.id,
        });
      }
    } catch (persistErr) {
      await stripe.checkout.sessions.expire(session.id).catch(() => {});
      if (couponReserved && appliedCode) {
        await releasePromoReservationTransaction({ codeRaw: appliedCode, capsuleId }).catch(() => {});
      }
      throw persistErr;
    }

    return NextResponse.json({
      url: session.url,
      capsuleId,
      analytics: {
        currency: GA_CURRENCY,
        value: finalTotalCents / 100,
        ...(appliedCode ? { coupon: appliedCode } : {}),
        items: buildGaItems({
          isPorteClef,
          withNfc,
          storage: validStorage,
          withSmartSearch,
          mainCents: mainLineCents,
          smartCents: smartLineCents,
          coupon: appliedCode || undefined,
        }),
      },
    });
  } catch (err: unknown) {
    console.error("[stripe/checkout]", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
