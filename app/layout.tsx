import type { Metadata } from "next";
import { Cormorant_Garamond, Cormorant } from "next/font/google";
import CookieBanner from "./components/CookieBanner";
import AnalyticsWrapper from "./components/AnalyticsWrapper";
import ReviewsSideBanner from "./components/ReviewsSideBanner";
import "./globals.css";
import AuthProvider from "./components/AuthProvider";
import { SITE_URL } from "./lib/site";

const cormorantGaramond = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const cormorant = Cormorant({
  variable: "--font-cormorant-display",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "VOSEKKO — Fusionnez vos souvenirs",
  description: "Transformez vos messages audio en souvenirs éternels. Vocapsules et livres de mémoire.",
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    siteName: "VOSEKKO",
    locale: "fr_FR",
    title: "VOSEKKO — Fusionnez vos souvenirs",
    description: "Transformez vos messages audio en souvenirs éternels. Vocapsules et livres de mémoire.",
    images: [{ url: "/images/produit/formats_differents.png", alt: "Porte-clés audio VOSEKKO en bois" }],
  },
  twitter: { card: "summary_large_image" },
};

const siteJsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "VOSEKKO",
    url: SITE_URL,
    logo: `${SITE_URL}/vosekko-logo.png`,
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "VOSEKKO",
    url: SITE_URL,
    inLanguage: "fr-FR",
  },
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      data-scroll-behavior="smooth"
      className={`${cormorantGaramond.variable} ${cormorant.variable} h-full antialiased`}
    >
      <body className="min-h-screen w-full bg-[#0d0a0f] text-[#f0e8d8]">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }} />
        <AuthProvider>{children}</AuthProvider>
        <ReviewsSideBanner />
        <AnalyticsWrapper />
        <CookieBanner />
      </body>
    </html>
  );
}
