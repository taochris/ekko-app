import type { Metadata } from "next";
import { SITE_URL } from "../lib/site";

const title = "Blog VOSEKKO — Guides d'export audio & inspirations mémoire";
const description =
  "Guides pas à pas pour exporter vos messages vocaux WhatsApp, Telegram, Messenger et Instagram sur iPhone et Android, et inspirations autour de la mémoire vocale.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/blog" },
  openGraph: {
    type: "website",
    siteName: "VOSEKKO",
    locale: "fr_FR",
    url: `${SITE_URL}/blog`,
    title,
    description,
  },
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
