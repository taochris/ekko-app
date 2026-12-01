import fs from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";
import { SITE_URL } from "./lib/site";
import { ARTICLES } from "./lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = ["", "/produit", "/numerique", "/comment-ca-marche", "/faq", "/blog", "/cgv"];
  const blogDir = path.join(process.cwd(), "app", "blog");
  const dirSlugs = fs.existsSync(blogDir)
    ? fs
        .readdirSync(blogDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(blogDir, d.name, "page.tsx")))
        .map((d) => d.name)
    : [];
  const slugs = Array.from(new Set([...ARTICLES.map((a) => a.slug), ...dirSlugs]));

  return [
    ...staticPaths.map((p) => ({ url: `${SITE_URL}${p}`, lastModified: new Date() })),
    ...slugs.map((slug) => {
      const meta = ARTICLES.find((a) => a.slug === slug);
      return {
        url: `${SITE_URL}/blog/${slug}`,
        lastModified: meta ? new Date(meta.datePublished) : new Date(),
      };
    }),
  ];
}
