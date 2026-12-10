import Image from "next/image";
import Link from "next/link";
import BlobBackground from "../BlobBackground";

export const accent = "#c9a96e";

export const lnk: React.CSSProperties = { color: accent, textDecoration: "underline", textUnderlineOffset: 3, textDecorationColor: `${accent}60` };

export function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="ekko-serif" style={{ fontSize: "clamp(22px, 4.5vw, 27px)", fontWeight: 400, color: accent, marginTop: 72, marginBottom: 24, lineHeight: 1.35 }}>
      {children}
    </h2>
  );
}

export function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="ekko-serif" style={{ fontSize: "clamp(18px, 3.8vw, 21px)", fontWeight: 500, color: "#f3e3be", marginTop: 40, marginBottom: 16, lineHeight: 1.4 }}>
      {children}
    </h3>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="ekko-serif" style={{ fontSize: 18, color: "rgba(240,232,216,0.88)", lineHeight: 1.9, marginBottom: 26 }}>
      {children}
    </p>
  );
}

export function Highlight({ children }: { children: React.ReactNode }) {
  return (
    <blockquote style={{ margin: "44px 0", padding: "8px 0 8px 26px", borderLeft: `2px solid ${accent}` }}>
      <p className="ekko-serif" style={{ fontSize: "clamp(20px, 4.5vw, 25px)", fontStyle: "italic", fontWeight: 300, color: "#f3e3be", lineHeight: 1.6, margin: 0 }}>
        {children}
      </p>
    </blockquote>
  );
}

export function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="ekko-serif" style={{ listStyle: "none", padding: 0, margin: "0 0 28px" }}>
      {items.map((t, i) => (
        <li key={i} style={{ position: "relative", paddingLeft: 30, marginBottom: 14, fontSize: 18, lineHeight: 1.7, color: "rgba(240,232,216,0.88)" }}>
          <span aria-hidden style={{ position: "absolute", left: 4, top: 12, width: 8, height: 8, borderRadius: "50%", background: accent }} />
          {t}
        </li>
      ))}
    </ul>
  );
}

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="ekko-serif" style={{ listStyle: "none", padding: 0, margin: "0 0 28px", counterReset: "ed-step" }}>
      {items.map((t, i) => (
        <li key={i} style={{ position: "relative", paddingLeft: 46, marginBottom: 18, fontSize: 18, lineHeight: 1.7, color: "rgba(240,232,216,0.88)" }}>
          <span aria-hidden style={{ position: "absolute", left: 0, top: 2, width: 30, height: 30, borderRadius: "50%", border: `1px solid ${accent}80`, color: accent, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {i + 1}
          </span>
          {t}
        </li>
      ))}
    </ol>
  );
}

export function Src({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: `${accent}b0`, fontSize: 13, fontStyle: "italic", textDecoration: "underline", textUnderlineOffset: 2 }}>
      {children}
    </a>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="ekko-serif" style={{ margin: "32px 0", padding: "22px 24px", borderRadius: 16, background: "rgba(201,169,110,0.06)", border: `1px solid ${accent}30`, fontSize: 16.5, lineHeight: 1.8, color: "rgba(240,232,216,0.85)" }}>
      {children}
    </div>
  );
}

const navBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(243,227,190,0.88)",
  fontSize: 12, fontWeight: 600, letterSpacing: "0.16em", textTransform: "uppercase",
};

export type EditorialShellProps = {
  jsonLd: object;
  h1: string;
  subtitle?: string;
  dateLabel: string;
  readTime: string;
  heroSrc: string;
  imageAlt: string;
  heroPosition?: string;
  mobileHeroPosition?: string;
  ctaLabel: string;
  related: { href: string; label: string }[];
  children: React.ReactNode;
};

export function EditorialShell({ jsonLd, h1, subtitle, dateLabel, readTime, heroSrc, imageAlt, heroPosition = "50% 30%", mobileHeroPosition = "50% 40%", ctaLabel, related, children }: EditorialShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden" style={{ background: "#0d0a0f", ["--ed-mpos" as string]: mobileHeroPosition }}>
      <style>{`
        .ed-nav:hover { background: rgba(201,169,110,0.12) !important; color: rgba(201,169,110,0.9) !important; }
        .ed-cta:hover { transform: translateY(-2px); box-shadow: 0 10px 34px rgba(201,169,110,0.35); }
        .ed-related:hover { border-color: ${accent}50 !important; background: rgba(201,169,110,0.05) !important; }
        .ed-img { position: absolute; top: 0; right: 0; bottom: 0; width: 64%; -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 35%); mask-image: linear-gradient(90deg, transparent 0%, #000 35%); }
        .ed-shade { background: linear-gradient(90deg, rgba(13,10,15,0.9) 0%, rgba(13,10,15,0.55) 50%, rgba(13,10,15,0) 75%), linear-gradient(0deg, #0d0a0f 0%, rgba(13,10,15,0) 40%); }
        .ed-text { padding-top: 11rem; }
        @media (max-width: 767px) {
          .ed-header { min-height: 0 !important; }
          .ed-img { inset: 0 0 auto 0; width: 100%; height: 470px; -webkit-mask-image: none; mask-image: none; }
          .ed-img img { object-position: var(--ed-mpos) !important; }
          .ed-shade { background: linear-gradient(180deg, rgba(13,10,15,0.55) 0%, rgba(13,10,15,0) 22%), linear-gradient(0deg, #0d0a0f 0%, #0d0a0f 40%, rgba(13,10,15,0) 68%); }
          .ed-text { padding-top: 440px; }
        }
      `}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <BlobBackground variant="deuil" />

      <nav className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-5 md:px-14 md:py-7">
        <Link href="/" aria-label="VOSEKKO — accueil">
          <img src="/vosekko-logo.png" alt="VOSEKKO" style={{ height: 120, width: "auto", objectFit: "contain", mixBlendMode: "screen" }} />
        </Link>
        <Link href="/blog" className="ed-nav ekko-serif text-sm px-4 py-2 rounded-full transition-all duration-200" style={navBtn}>
          ← Blog
        </Link>
      </nav>

      <header className="ed-header relative z-10" style={{ minHeight: "min(88vh, 720px)", display: "flex", alignItems: "flex-end" }}>
        <div className="ed-img">
          <Image src={heroSrc} alt={imageAlt} fill priority sizes="100vw" style={{ objectFit: "cover", objectPosition: heroPosition }} />
        </div>
        <div aria-hidden className="ed-shade" style={{ position: "absolute", inset: 0 }} />
        <div className="ed-text relative px-6 pb-14 md:pb-20 w-full max-w-3xl mx-auto md:mx-0 md:ml-[max(3.5rem,calc((100vw-72rem)/2))]">
          <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: accent, marginBottom: 22 }}>
            Guide pratique <span style={{ color: "rgba(240,232,216,0.4)", letterSpacing: "0.1em", marginLeft: 10 }}>· {dateLabel} · {readTime} de lecture</span>
          </p>
          <h1 className="ekko-serif" style={{ fontSize: "clamp(30px, 6vw, 52px)", fontWeight: 400, color: "#f3e3be", lineHeight: 1.2, marginBottom: 24 }}>
            {h1}
          </h1>
          {subtitle && (
            <>
              <div style={{ width: 56, height: 2, background: accent, marginBottom: 22 }} />
              <p className="ekko-serif" style={{ fontSize: "clamp(18px, 3.5vw, 24px)", fontStyle: "italic", color: "rgba(240,232,216,0.85)", lineHeight: 1.5, margin: 0, maxWidth: 520 }}>
                {subtitle}
              </p>
            </>
          )}
        </div>
      </header>

      <main className="relative z-10 px-6 pb-32 pt-12 max-w-2xl mx-auto">
        <article>
          {children}

          <div style={{ marginTop: 64, padding: "44px 28px", textAlign: "center", borderTop: `1px solid ${accent}30`, borderBottom: `1px solid ${accent}30` }}>
            <p className="ekko-serif" style={{ fontSize: "clamp(17px, 3.8vw, 20px)", fontWeight: 600, color: "#f3e3be", lineHeight: 1.6, margin: "0 0 30px" }}>
              VOSEKKO — Retrouvez, rassemblez et offrez les voix qui comptent.
            </p>
            <Link
              href="/produit"
              className="ed-cta ekko-serif"
              style={{ display: "inline-block", padding: "15px 34px", borderRadius: 50, background: `linear-gradient(135deg, ${accent}, #a8854a)`, color: "#0d0a0f", fontSize: 14, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", textDecoration: "none", transition: "transform 0.2s, box-shadow 0.2s", lineHeight: 1.4 }}
            >
              {ctaLabel}
            </Link>
          </div>

          <aside aria-label="Articles à lire aussi" style={{ marginTop: 64 }}>
            <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: `${accent}90`, marginBottom: 18 }}>À lire aussi</p>
            {related.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="ed-related ekko-serif"
                style={{ display: "block", padding: "18px 22px", marginBottom: 12, borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", color: "#f0e8d8", fontSize: 16, lineHeight: 1.5, textDecoration: "none", transition: "border-color 0.25s, background 0.25s" }}
              >
                {r.label} <span style={{ color: accent }}>→</span>
              </Link>
            ))}
          </aside>
        </article>
      </main>
    </div>
  );
}
