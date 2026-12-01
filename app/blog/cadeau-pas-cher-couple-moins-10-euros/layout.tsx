import { buildArticleMetadata, buildArticleJsonLd } from "../../lib/blog";

const SLUG = "cadeau-pas-cher-couple-moins-10-euros";
export const metadata = buildArticleMetadata(SLUG);
const jsonLd = buildArticleJsonLd(SLUG);

export default function ArticleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
      {children}
    </>
  );
}
