import type { Metadata } from "next";
import { SITE_URL } from "../lib/site";
import { getPublicPricingSnapshot } from "../lib/pricing";
import { computeStats, getApprovedReviews } from "../lib/reviews";
import {
  formatEurFromCents,
  formatSchemaPriceFromCents,
  ResolvedSkuPrice,
} from "../lib/pricingTypes";

export const dynamic = "force-dynamic";

const image = `${SITE_URL}/images/produit/formats_differents.png`;

// Pays autorisés dans Stripe Checkout (app/api/stripe/checkout/route.ts) : FR, BE, CH, LU, MC
// Délais harmonisés (FAQ + CGV art. 7) : 2 à 3 jours ouvrés de fabrication + 3 à 4 jours ouvrés d'expédition = 5 à 7 jours ouvrés au total, expédition gratuite.
const SHIPPING_COUNTRIES = ["FR", "BE", "CH", "LU", "MC"] as const;

const shippingDetails = SHIPPING_COUNTRIES.map((country) => ({
  "@type": "OfferShippingDetails",
  shippingRate: {
    "@type": "MonetaryAmount",
    value: "0.00",
    currency: "EUR",
  },
  shippingDestination: {
    "@type": "DefinedRegion",
    addressCountry: country,
  },
  deliveryTime: {
    "@type": "ShippingDeliveryTime",
    handlingTime: {
      "@type": "QuantitativeValue",
      minValue: 2,
      maxValue: 3,
      unitCode: "DAY",
    },
    transitTime: {
      "@type": "QuantitativeValue",
      minValue: 3,
      maxValue: 4,
      unitCode: "DAY",
    },
  },
}));

const hasMerchantReturnPolicy = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: SHIPPING_COUNTRIES,
  returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
  merchantReturnLink: `${SITE_URL}/cgv`,
  itemDefectReturnMethod: "https://schema.org/ReturnByMail",
  itemDefectReturnFees: "https://schema.org/FreeReturn",
  customerRemorseReturnFees: "https://schema.org/ReturnNotPermitted",
};

function buildOfferSchema(sku: ResolvedSkuPrice, variantParam: "qr" | "nfc", label: string) {
  const effectiveStr = formatSchemaPriceFromCents(sku.effectivePriceCents);
  const baseStr = formatSchemaPriceFromCents(sku.basePriceCents);
  const offerUrl = `${SITE_URL}/produit?variant=${variantParam}`;

  return {
    "@type": "Offer",
    sku: variantParam === "nfc" ? "vosekko-porte-cle-qr-nfc" : "vosekko-porte-cle-qr",
    name: label,
    price: effectiveStr,
    priceCurrency: "EUR",
    ...(sku.isOnSale && sku.saleEndsAt
      ? {
          priceValidUntil: sku.saleEndsAt.slice(0, 10),
          priceSpecification: [
            {
              "@type": "UnitPriceSpecification",
              price: effectiveStr,
              priceCurrency: "EUR",
              ...(sku.saleStartsAt ? { validFrom: sku.saleStartsAt } : {}),
              validThrough: sku.saleEndsAt,
            },
            {
              "@type": "UnitPriceSpecification",
              priceType: "https://schema.org/StrikethroughPrice",
              price: baseStr,
              priceCurrency: "EUR",
            },
          ],
        }
      : {}),
    availability: "https://schema.org/InStock",
    itemCondition: "https://schema.org/NewCondition",
    url: offerUrl,
    shippingDetails,
    hasMerchantReturnPolicy,
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const snapshot = await getPublicPricingSnapshot();
  const minKeychainCents = Math.min(
    snapshot.skus.porte_clef_qr.effectivePriceCents,
    snapshot.skus.porte_clef_nfc.effectivePriceCents
  );
  const title = "Porte-clé audio personnalisé avec QR code et option NFC | VOSEKKO";
  const description = `Réunissez plusieurs messages vocaux de vos proches et réécoutez-les en scannant un porte-clé en bois gravé avec QR code, ou via l'option NFC. Dès ${formatEurFromCents(minKeychainCents)}, 20 ans d'accès en ligne.`;

  return {
    title,
    description,
    alternates: { canonical: "/produit" },
    openGraph: {
      type: "website",
      siteName: "VOSEKKO",
      locale: "fr_FR",
      url: "/produit",
      title,
      description,
      images: [{ url: image, alt: "Porte-clés audio VOSEKKO en bois : formats carré, rectangulaire et arrondi" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ProduitLayout({ children }: { children: React.ReactNode }) {
  // Lecture publique pure : évalue les tarifs et promotions programmées selon l'heure actuelle
  // sans déclencher de réconciliation externe (celle-ci est assurée par Cloud Scheduler toutes les 6h et par les actions admin).
  const snapshot = await getPublicPricingSnapshot();

  const qrSku = snapshot.skus.porte_clef_qr;
  const nfcSku = snapshot.skus.porte_clef_nfc;
  const minKeychainCents = Math.min(qrSku.effectivePriceCents, nfcSku.effectivePriceCents);
  const description = `Réunissez plusieurs messages vocaux de vos proches et réécoutez-les en scannant un porte-clé en bois gravé avec QR code, ou via l'option NFC. Dès ${formatEurFromCents(minKeychainCents)}, 20 ans d'accès en ligne.`;

  const approved = await getApprovedReviews(50);
  const stats = computeStats(approved);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Porte-clé audio personnalisé avec QR code",
    description,
    image: [image],
    url: `${SITE_URL}/produit`,
    brand: { "@type": "Brand", name: "VOSEKKO" },
    material: "Bois",
    offers: [
      buildOfferSchema(qrSku, "qr", "QR code gravé"),
      buildOfferSchema(nfcSku, "nfc", "QR code + puce NFC"),
    ],
    ...(stats.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: stats.average.toFixed(1),
            reviewCount: stats.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: approved.slice(0, 10).map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.name },
            datePublished: r.createdAt.slice(0, 10),
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
            reviewBody: r.text,
          })),
        }
      : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
