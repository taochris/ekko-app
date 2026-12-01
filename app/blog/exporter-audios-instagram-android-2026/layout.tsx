import { buildArticleMetadata, buildArticleJsonLd } from "../../lib/blog";

const SLUG = "exporter-audios-instagram-android-2026";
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
