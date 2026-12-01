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

const offer = (name: string, price: string) => ({
  "@type": "Offer",
  name,
  price,
  priceCurrency: "EUR",
  availability: "https://schema.org/InStock",
  itemCondition: "https://schema.org/NewCondition",
  url: `${SITE_URL}/produit`,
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
