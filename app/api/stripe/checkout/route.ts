import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createCapsule, updateCapsule } from "../../../lib/capsules";
import {
  getPublicPricingSnapshot,
  reservePromoCodeTransaction,
} from "../../../lib/pricing";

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
    } = await req.json();
    const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
    const isPorteClef = product === "porteClef";
    const withNfc = isPorteClef && nfcEnabled === true;
    const withSmartSearch = smartSearchEnabled === true;
    const isAdvancePayment = advancePayment === true && withSmartSearch;
    const validStorage = storage === 100 ? 100 : storage === 200 ? 200 : 0;
    const safeUploadId = typeof uploadId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(uploadId) ? uploadId : "";
    const safeEngraveName = typeof engraveName === "string" ? engraveName.trim().slice(0, 20) : "";
    if (isPorteClef) console.log(`[checkout] engravingFont reçu="${engravingFont}" engraveName="${safeEngraveName}"`);

    // 0. Calculer les tarifs effectifs côté serveur depuis Firestore (source unique de vérité)
    const pricingSnapshot = await getPublicPricingSnapshot();
    const baseProductCents = isPorteClef
      ? (withNfc
          ? pricingSnapshot.skus.porte_clef_nfc.effectivePriceCents
          : pricingSnapshot.skus.porte_clef_qr.effectivePriceCents)
      : validStorage === 100
        ? pricingSnapshot.skus.numerique_1an.effectivePriceCents
        : validStorage === 200
          ? pricingSnapshot.skus.numerique_2ans.effectivePriceCents
          : pricingSnapshot.skus.numerique_7j.effectivePriceCents;
    const smartOptionCents = withSmartSearch
      ? pricingSnapshot.skus.option_smart.effectivePriceCents
      : 0;
    const subtotalCents = baseProductCents + smartOptionCents;

    // 1. Créer la capsule Firestore en statut "pending"
    const capsuleId = await createCapsule({
      uid: uid || "anonymous",
      theme: theme || "deuil",
      accentColor: accentColor || "#c9a96e",
      storageOption: isPorteClef ? 200 : validStorage,
      uploadId: safeUploadId,
      productType: isPorteClef ? "porteClef" : "numerique",
      smartSearchEnabled: withSmartSearch,
      advancePayment: isAdvancePayment,
      ...(manifest ? { manifest } : {}),
      ...(isPorteClef ? { engraveName: safeEngraveName, format, material: material || "bois", engravingFont: engravingFont || "Georgia, serif", nfcEnabled: withNfc } : {}),
      customerEmail: email || "",
    });

    // 1b. Si un code promo / coupon unique est fourni, le valider et créer une réservation temporaire atomique (35 min)
    // Le coupon ne sera consommé définitivement qu'après confirmation du paiement Stripe, et sera libéré si le client abandonne.
    let discountCents = 0;
    let appliedCode = "";
    if (typeof promoCode === "string" && promoCode.trim()) {
      const promoRes = await reservePromoCodeTransaction({
        codeRaw: promoCode,
        productType: isPorteClef ? "porteClef" : "numerique",
        subtotalCents,
        capsuleId,
        customerEmail: email || "",
      });
      discountCents = promoRes.discountCents;
      appliedCode = promoRes.code;
    }

    const finalTotalCents = Math.max(50, subtotalCents - discountCents);

    // Garantir une cohérence stricte entre le prix présenté au client et celui facturé par Stripe
    if (
      typeof expectedTotalCents === "number" &&
      Number.isFinite(expectedTotalCents) &&
      Math.round(expectedTotalCents) !== finalTotalCents
    ) {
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
      ...(appliedCode ? { promoCode: appliedCode, discountCents } : {}),
    } as Record<string, unknown>);

    // ── Bypass dev : pas de Stripe si c'est le compte dev (ou mode development local) ──
    const devUid = process.env.NEXT_PUBLIC_DEV_UID;
    const isAllowedDevBypass =
      devBypass &&
      (process.env.NODE_ENV === "development" ||
        process.env.NEXT_PUBLIC_DEV_BYPASS === "true" ||
        (!!devUid && uid === devUid));
    if (isAllowedDevBypass) {
      await fetch(`${origin}/api/capsules/${capsuleId}/dev-claim`, { method: "POST" });
      return NextResponse.json({ capsuleId });
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2026-03-25.dahlia",
    });

    // 2. Session Stripe avec capsuleId en metadata (consommé par le webhook)
    // Si une remise par code est appliquée, elle est déduite de la ligne principale (avec l'option IA séparée le cas échéant)
    const mainLineCents = Math.max(50, baseProductCents - discountCents);
    const lineItem = isPorteClef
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
    if (withSmartSearch) {
      lineItems.push({
        price_data: {
          currency: "eur",
          unit_amount: smartOptionCents,
          product_data: {
            name: "Option Souvenirs intelligents",
            description: "Recherche intelligente par le sens (EmbeddingGemma 2) · Marque-pages personnalisés dans le lecteur",
          },
        },
        quantity: 1,
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: lineItems,
      // Expiration de la session Stripe à 30 minutes (minimum autorisé par Stripe Checkout) :
      // déclenche `checkout.session.expired` et libère immédiatement tout coupon réservé en cas d'abandon.
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      metadata: {
        capsuleId,
        customerEmail: email || "",
        productType: isPorteClef ? "porteClef" : "numerique",
        smartSearchEnabled: String(withSmartSearch),
        advancePayment: String(isAdvancePayment),
        billedAmountCents: String(finalTotalCents),
        ...(appliedCode ? { promoCode: appliedCode, discountCents: String(discountCents) } : {}),
        ...(isPorteClef ? { engraveName: safeEngraveName || "", format: format || "", engravingFont: engravingFont || "Georgia, serif", nfcEnabled: String(withNfc) } : {}),
      },
      ...(isPorteClef ? {
        shipping_address_collection: { allowed_countries: ["FR", "BE", "CH", "LU", "MC"] },
        phone_number_collection: { enabled: true },
      } : {}),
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

    return NextResponse.json({ url: session.url, capsuleId });
  } catch (err) {
    console.error("[stripe/checkout]", err);
    return NextResponse.json({ error: "Erreur lors de la création du paiement." }, { status: 500 });
  }
}
