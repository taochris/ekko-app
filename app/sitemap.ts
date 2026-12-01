import type { MetadataRoute } from "next";

const base = "https://vosekko.com";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/produit", "/numerique", "/comment-ca-marche", "/faq", "/blog", "/cgv"].map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
  }));
}
