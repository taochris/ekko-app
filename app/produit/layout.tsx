import type { Metadata } from "next";
import { SITE_URL } from "../lib/site";

const title = "Porte-clé audio personnalisé avec QR code et option NFC | VOSEKKO";
const description =
  "Réunissez plusieurs messages vocaux de vos proches et réécoutez-les en scannant un porte-clé en bois gravé avec QR code, ou via l'option NFC. Dès 24,90 €, 20 ans d'accès en ligne.";
const image = `${SITE_URL}/images/produit/formats_differents.png`;

export const metadata: Metadata = {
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

// Pays autorisés dans Stripe Checkout (app/api/stripe/checkout/route.ts) : FR, BE, CH, LU, MC
// Délais publiés (FAQ + CGV art. 7) : 2 à 3 jours ouvrés de fabrication + 2 à 4 jours ouvrés d'expédition (5 à 7 jours ouvrés au total), expédition gratuite.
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
      minValue: 2,
      maxValue: 4,
      unitCode: "DAY",
    },
  },
}));

// CGV art. 6 (L.221-28 3° : bien nettement personnalisé non soumis au droit de rétractation de 14 jours)
// et art. 7 (garantie légale de conformité et des vices cachés en cas de produit endommagé, erreur ou défaut, sans frais pour le client).
const hasMerchantReturnPolicy = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: SHIPPING_COUNTRIES,
  returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
  merchantReturnLink: `${SITE_URL}/cgv`,
  itemDefectReturnMethod: "https://schema.org/ReturnByMail",
  itemDefectReturnFees: "https://schema.org/FreeReturn",
  customerRemorseReturnFees: "https://schema.org/ReturnNotPermitted",
};

const offer = (name: string, price: string) => ({
  "@type": "Offer",
  name,
  price,
  priceCurrency: "EUR",
  availability: "https://schema.org/InStock",
  itemCondition: "https://schema.org/NewCondition",
  url: `${SITE_URL}/produit`,
  shippingDetails,
  hasMerchantReturnPolicy,
});

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Product",
  name: "Porte-clé audio personnalisé avec QR code",
  description,
  image: [image],
  url: `${SITE_URL}/produit`,
  brand: { "@type": "Brand", name: "VOSEKKO" },
  material: "Bois",
  offers: [offer("QR code gravé", "24.90"), offer("QR code + puce NFC", "27.90")],
};

export default function ProduitLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
