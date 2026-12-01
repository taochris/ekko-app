import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Porte-clé audio personnalisé avec QR code et option NFC | VOSEKKO",
  description:
    "Réunissez plusieurs messages vocaux de vos proches et réécoutez-les en scannant un porte-clé en bois gravé avec QR code, ou via l'option NFC. Dès 24,90 €, 20 ans d'accès en ligne.",
  alternates: { canonical: "https://vosekko.com/produit" },
};

export default function ProduitLayout({ children }: { children: React.ReactNode }) {
  return children;
}
