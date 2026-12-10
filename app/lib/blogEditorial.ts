import type { Metadata } from "next";
import { SITE_URL } from "./site";

export type EditorialConfig = {
  slug: string;
  title: string;
  headline: string;
  subtitle?: string;
  description: string;
  keywords: string[];
  section: string;
  imageAlt: string;
  published: string;
};

export const editorialOgImage = (slug: string) => `${SITE_URL}/images/blog/${slug}-og.webp`;

export function buildEditorialMetadata(c: EditorialConfig): Metadata {
  const url = `${SITE_URL}/blog/${c.slug}`;
  const image = editorialOgImage(c.slug);
  return {
    title: c.title,
    description: c.description,
    keywords: c.keywords,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      siteName: "VOSEKKO",
      locale: "fr_FR",
      title: c.title,
      description: c.description,
      publishedTime: c.published,
      section: c.section,
      images: [{ url: image, width: 1200, height: 675, alt: c.imageAlt }],
    },
    twitter: { card: "summary_large_image", title: c.title, description: c.description, images: [image] },
  };
}

export function buildEditorialJsonLd(c: EditorialConfig) {
  const url = `${SITE_URL}/blog/${c.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: c.headline,
    ...(c.subtitle ? { alternativeHeadline: c.subtitle } : {}),
    description: c.description,
    image: [editorialOgImage(c.slug)],
    inLanguage: "fr-FR",
    articleSection: c.section,
    keywords: c.keywords.join(", "),
    datePublished: c.published,
    dateModified: c.published,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: { "@type": "Organization", name: "VOSEKKO", url: SITE_URL },
    publisher: {
      "@type": "Organization",
      name: "VOSEKKO",
      url: SITE_URL,
      logo: { "@type": "ImageObject", url: `${SITE_URL}/vosekko-logo.png` },
    },
  };
}
