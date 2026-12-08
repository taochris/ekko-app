import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import BlobBackground from "../../components/BlobBackground";
import { SITE_URL } from "../../lib/site";

const accent = "#c9a96e";
const SITE = SITE_URL;
const URL = `${SITE}/blog/cadeau-original-grands-parents`;
const TITLE = "Quel cadeau original offrir à ses grands-parents ? | VOSEKKO";
const H1 = "Quel cadeau original et touchant offrir à ses grands-parents ?";
const SUBTITLE = "Et si le plus beau cadeau était de pouvoir entendre ceux que l'on aime ?";
const DESCRIPTION = "Offrez à vos grands-parents un cadeau original et touchant : les voix de toute leur famille, accessibles d'un simple geste grâce au NFC.";
const IMAGE_ALT = "Une grand-mère rayonnante serre un porte-clé VOSEKKO tandis que sa petite-fille l'embrasse tendrement sur la joue.";
const OG_IMAGE = `${SITE}/images/blog/cadeau-original-grands-parents-og.webp`;
const PUBLISHED = "2026-12-07";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ["cadeau original pour grands-parents", "cadeau pour mamie", "cadeau pour papy", "cadeau émotionnel pour grands-parents", "cadeau pour personne âgée"],
  alternates: { canonical: URL },
  openGraph: {
    type: "article",
    url: URL,
    siteName: "VOSEKKO",
    locale: "fr_FR",
    title: TITLE,
    description: DESCRIPTION,
    publishedTime: PUBLISHED,
    section: "Cadeaux et émotions",
    images: [{ url: OG_IMAGE, width: 1024, height: 576, alt: IMAGE_ALT }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  headline: H1,
  alternativeHeadline: SUBTITLE,
  description: DESCRIPTION,
  image: [OG_IMAGE],
  inLanguage: "fr-FR",
  articleSection: "Cadeaux et émotions",
  keywords: "cadeau original pour grands-parents, cadeau pour mamie, cadeau pour papy, cadeau émotionnel pour grands-parents, cadeau pour personne âgée",
  datePublished: PUBLISHED,
  dateModified: PUBLISHED,
  mainEntityOfPage: { "@type": "WebPage", "@id": URL },
  author: { "@type": "Organization", name: "VOSEKKO", url: SITE },
  publisher: {
    "@type": "Organization",
    name: "VOSEKKO",
    url: SITE,
    logo: { "@type": "ImageObject", url: `${SITE}/vosekko-logo.png` },
  },
};

const lnk: React.CSSProperties = { color: accent, textDecoration: "underline", textUnderlineOffset: 3, textDecorationColor: `${accent}60` };

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="ekko-serif" style={{ fontSize: "clamp(22px, 4.5vw, 27px)", fontWeight: 400, color: accent, marginTop: 72, marginBottom: 24, lineHeight: 1.35 }}>
      {children}
    </h2>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="ekko-serif" style={{ fontSize: 18, color: "rgba(240,232,216,0.88)", lineHeight: 1.9, marginBottom: 26 }}>
      {children}
    </p>
  );
}

function Highlight({ children }: { children: React.ReactNode }) {
  return (
    <blockquote style={{ margin: "44px 0", padding: "8px 0 8px 26px", borderLeft: `2px solid ${accent}` }}>
      <p className="ekko-serif" style={{ fontSize: "clamp(20px, 4.5vw, 25px)", fontStyle: "italic", fontWeight: 300, color: "#f3e3be", lineHeight: 1.6, margin: 0 }}>
        {children}
      </p>
    </blockquote>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="ekko-serif" style={{ listStyle: "none", padding: 0, margin: "0 0 28px" }}>
      {items.map((t) => (
        <li key={t} style={{ position: "relative", paddingLeft: 30, marginBottom: 14, fontSize: 18, lineHeight: 1.7, color: "rgba(240,232,216,0.88)" }}>
          <span aria-hidden style={{ position: "absolute", left: 4, top: 12, width: 8, height: 8, borderRadius: "50%", background: accent }} />
          {t}
        </li>
      ))}
    </ul>
  );
}

const navBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(243,227,190,0.88)",
  fontSize: 12, fontWeight: 600, letterSpacing: "0.16em", textTransform: "uppercase",
};

export default function CadeauOriginalGrandsParentsPage() {
  return (
    <div className="relative min-h-screen overflow-hidden" style={{ background: "#0d0a0f" }}>
      <style>{`
        .cgp-nav:hover { background: rgba(201,169,110,0.12) !important; color: rgba(201,169,110,0.9) !important; }
        .cgp-cta:hover { transform: translateY(-2px); box-shadow: 0 10px 34px rgba(201,169,110,0.35); }
        .cgp-img { position: absolute; top: 0; right: 0; bottom: 0; width: 64%; -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 35%); mask-image: linear-gradient(90deg, transparent 0%, #000 35%); }
        .cgp-shade { background: linear-gradient(90deg, rgba(13,10,15,0.96) 0%, rgba(13,10,15,0.82) 45%, rgba(13,10,15,0.3) 100%), linear-gradient(0deg, #0d0a0f 0%, rgba(13,10,15,0) 40%); }
        .cgp-text { padding-top: 11rem; }
        @media (max-width: 767px) {
          .cgp-header { min-height: 0 !important; }
          .cgp-img { inset: 0 0 auto 0; width: 100%; height: 470px; -webkit-mask-image: none; mask-image: none; }
          .cgp-img img { object-position: 38% 40% !important; }
          .cgp-shade { background: linear-gradient(180deg, rgba(13,10,15,0.55) 0%, rgba(13,10,15,0) 22%), linear-gradient(0deg, #0d0a0f 0%, #0d0a0f 40%, rgba(13,10,15,0) 68%); }
          .cgp-text { padding-top: 440px; }
        }
        .cgp-related:hover { border-color: ${accent}50 !important; background: rgba(201,169,110,0.05) !important; }
      `}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <BlobBackground variant="deuil" />

      <nav className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-5 md:px-14 md:py-7">
        <Link href="/" aria-label="VOSEKKO — accueil">
          <img src="/vosekko-logo.png" alt="VOSEKKO" style={{ height: 120, width: "auto", objectFit: "contain", mixBlendMode: "screen" }} />
        </Link>
        <Link href="/blog" className="cgp-nav ekko-serif text-sm px-4 py-2 rounded-full transition-all duration-200" style={navBtn}>
          ← Blog
        </Link>
      </nav>

      <header className="cgp-header relative z-10" style={{ minHeight: "min(88vh, 720px)", display: "flex", alignItems: "flex-end" }}>
        <div className="cgp-img">
          <Image
            src="/images/blog/cadeau-original-grands-parents-hero.webp"
            alt={IMAGE_ALT}
            fill
            priority
            sizes="100vw"
            style={{ objectFit: "cover", objectPosition: "50% 30%" }}
          />
        </div>
        <div aria-hidden className="cgp-shade" style={{ position: "absolute", inset: 0 }} />
        <div className="cgp-text relative px-6 pb-14 md:pb-20 w-full max-w-3xl mx-auto md:mx-0 md:ml-[max(3.5rem,calc((100vw-72rem)/2))]">
          <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: accent, marginBottom: 22 }}>
            Article de blog <span style={{ color: "rgba(240,232,216,0.4)", letterSpacing: "0.1em", marginLeft: 10 }}>· Décembre 2026 · 5 min de lecture</span>
          </p>
          <h1 className="ekko-serif" style={{ fontSize: "clamp(30px, 6vw, 52px)", fontWeight: 400, color: "#f3e3be", lineHeight: 1.2, marginBottom: 24 }}>
            {H1}
          </h1>
          <div style={{ width: 56, height: 2, background: accent, marginBottom: 22 }} />
          <p className="ekko-serif" style={{ fontSize: "clamp(18px, 3.5vw, 24px)", fontStyle: "italic", color: "rgba(240,232,216,0.85)", lineHeight: 1.5, margin: 0, maxWidth: 520 }}>
            {SUBTITLE}
          </p>
        </div>
      </header>

      <main className="relative z-10 px-6 pb-32 pt-12 max-w-2xl mx-auto">
        <article>
          <P>Chaque année, à l&apos;approche d&apos;un anniversaire, de Noël ou de la fête des grands-mères, la même question revient : que pourrait-on leur offrir cette fois-ci ?</P>
          <P>Des fleurs, une boîte de chocolats, un parfum, un album photo… Les idées ne manquent pas, mais nous avons parfois l&apos;impression d&apos;avoir déjà tout offert.</P>
          <Highlight>Et si, plutôt que de chercher un nouvel objet, nous leur offrions une nouvelle façon de profiter des personnes qu&apos;ils aiment ?</Highlight>

          <H2>Que peut-on offrir à des grands-parents qui ont déjà tout ?</H2>
          <P>Avec les années, les objets s&apos;accumulent. Mais les moments passés en famille prennent souvent une place de plus en plus importante.</P>
          <P>Pour trouver un cadeau réellement personnel, plusieurs idées peuvent être envisagées :</P>
          <List items={[
            "Organiser une journée réunissant toute la famille.",
            "Créer un album de souvenirs à travers les générations.",
            "Faire réaliser un portrait de famille.",
            "Préparer un livre contenant les anecdotes de leurs enfants et petits-enfants.",
            "Rassembler les voix de toute la famille dans un souvenir audio personnalisé.",
          ]} />
          <P>Cette dernière idée permet d&apos;offrir quelque chose que les photographies ne peuvent pas restituer : une voix, une intonation, un rire ou une manière bien particulière de dire &laquo;&nbsp;je t&apos;aime&nbsp;&raquo;.</P>

          <H2>Lorsque les kilomètres séparent les générations</H2>
          <P>Les enfants grandissent, poursuivent leurs études, travaillent et construisent leur propre vie. Les familles vivent parfois à plusieurs centaines de kilomètres les unes des autres.</P>
          <P>Les visites deviennent moins fréquentes, même lorsque les liens restent très forts.</P>
          <P>Imaginez une grand-mère qui pourrait retrouver, à tout moment, les rires de ses petits-enfants, leurs premières paroles, leurs petites histoires ou leurs déclarations d&apos;affection.</P>
          <P>Pas seulement les entendre une fois, le jour où elle reçoit son cadeau, mais pouvoir les réécouter chaque fois qu&apos;elle en ressent l&apos;envie.</P>
          <Highlight>C&apos;est une autre manière de partager sa présence malgré la distance.</Highlight>
          <P>C&apos;est la même intuition que celle développée dans notre article sur <Link href="/blog/cadeau-original-touchant" style={lnk}>le cadeau original et touchant à offrir à une personne que l&apos;on aime</Link> : certains des plus beaux cadeaux sont des souvenirs que l&apos;on revit.</P>

          <H2>Des souvenirs que nous possédons parfois déjà</H2>
          <P>Nos téléphones contiennent souvent des années de conversations familiales.</P>
          <P>Des messages de bonne nuit, des chansons improvisées par les enfants, des souhaits d&apos;anniversaire, des anecdotes amusantes ou de simples mots du quotidien.</P>
          <P>Pris séparément, ces messages peuvent sembler anodins. Rassemblés, ils racontent une partie de l&apos;histoire d&apos;une famille.</P>
          <P>Avec <Link href="/produit" style={lnk}>VOSEKKO</Link>, il est possible de sélectionner plusieurs messages vocaux, d&apos;ajouter de nouveaux enregistrements et de créer une collection personnalisée de souvenirs sonores.</P>
          <P>L&apos;intelligence artificielle peut également aider à retrouver des moments précieux parmi les nombreux fichiers audio importés, sans devoir passer des heures à tout réécouter. Vous trouverez dans nos <Link href="/blog" style={lnk}>inspirations et guides</Link> comment exporter vos vocaux depuis votre téléphone.</P>

          <H2>Nous avons aussi pensé à ceux qui ne sont pas à l&apos;aise avec la technologie</H2>
          <P>Les nouvelles technologies ne sont pas toujours synonymes de simplicité.</P>
          <P>Pour certaines personnes, télécharger une application, retenir un mot de passe, retrouver un fichier ou scanner un QR code représente une difficulté.</P>
          <P>En concevant VOSEKKO, nous avons voulu que le plaisir de réécouter un souvenir ne dépende pas de la maîtrise des outils numériques.</P>
          <P>C&apos;est pourquoi nous proposons un porte-clé équipé de la technologie sans contact NFC.</P>
          <P>Le principe est simple : il suffit d&apos;approcher un smartphone compatible du porte-clé pour accéder au lecteur audio. Le détail du parcours est expliqué sur la page <Link href="/comment-ca-marche" style={lnk}>Comment ça marche</Link>.</P>
          <P>Pas d&apos;application VOSEKKO à installer. Pas de fichier à rechercher dans les conversations. Pas de manipulation complexe.</P>
          <P>Selon le téléphone, il peut simplement être nécessaire de le déverrouiller ou de toucher la notification qui apparaît.</P>
          <Highlight>Une technologie sophistiquée qui permet finalement un geste très naturel.</Highlight>

          <H2>Un cadeau que l&apos;on peut préparer tous ensemble</H2>
          <P>Pourquoi ne pas demander à chaque membre de la famille de participer ?</P>
          <P>Les enfants peuvent raconter leur plus beau souvenir avec leurs grands-parents. Les petits-enfants peuvent chanter, raconter une histoire ou simplement leur dire combien ils les aiment.</P>
          <P>On peut également retrouver d&apos;anciens messages vocaux et les mélanger à ces nouveaux enregistrements.</P>
          <P>Quelques minutes de préparation pour chacun peuvent ainsi devenir une véritable collection de souvenirs familiaux.</P>
          <P>Cette collection sonore, appelée <Link href="/numerique" style={lnk}>Vocapsule</Link>, peut être offerte sous forme numérique ou associée à un <Link href="/produit" style={lnk}>porte-clé personnalisé</Link>.</P>
          <P>Un petit objet qui contient quelque chose de beaucoup plus grand : une partie de l&apos;histoire de toute une famille.</P>

          <H2>La meilleure technologie est parfois celle que l&apos;on ne remarque plus</H2>
          <P>On imagine souvent l&apos;intelligence artificielle comme une technologie complexe, capable de transformer profondément notre quotidien.</P>
          <P>Mais elle peut aussi répondre à des besoins très simples et profondément humains.</P>
          <P>Retrouver un rire oublié. Rassembler les voix d&apos;une famille. Permettre à une grand-mère de réécouter ses petits-enfants sans avoir à comprendre comment tout cela fonctionne.</P>
          <P>Chez VOSEKKO, nous croyons que la technologie doit s&apos;adapter à l&apos;humain, et non l&apos;inverse.</P>
          <Highlight>Parce qu&apos;il n&apos;y a pas d&apos;âge pour profiter de ses souvenirs.</Highlight>

          <div style={{ marginTop: 64, padding: "44px 28px", textAlign: "center", borderTop: `1px solid ${accent}30`, borderBottom: `1px solid ${accent}30` }}>
            <p className="ekko-serif" style={{ fontSize: "clamp(17px, 3.8vw, 20px)", fontWeight: 600, color: "#f3e3be", lineHeight: 1.6, margin: "0 0 14px" }}>
              L&apos;intelligence artificielle pour retrouver vos souvenirs. La simplicité d&apos;un geste pour les revivre.
            </p>
            <p className="ekko-serif" style={{ fontSize: "clamp(17px, 3.8vw, 20px)", fontWeight: 600, color: "#f3e3be", lineHeight: 1.6, margin: "0 0 30px" }}>
              VOSEKKO — Retrouvez, rassemblez et offrez les voix qui comptent.
            </p>
            <Link
              href="/produit"
              className="cgp-cta ekko-serif"
              style={{ display: "inline-block", padding: "15px 34px", borderRadius: 50, background: `linear-gradient(135deg, ${accent}, #a8854a)`, color: "#0d0a0f", fontSize: 14, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", textDecoration: "none", transition: "transform 0.2s, box-shadow 0.2s", lineHeight: 1.4 }}
            >
              Créer un souvenir audio pour mes grands-parents
            </Link>
          </div>

          <aside aria-label="Articles à lire aussi" style={{ marginTop: 64 }}>
            <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: `${accent}90`, marginBottom: 18 }}>À lire aussi</p>
            {[
              { href: "/blog/cadeau-original-touchant", label: "Quel cadeau original et touchant offrir à une personne que l'on aime ?" },
              { href: "/blog/conversations-numeriques-memoire-2026", label: "Nos conversations sont-elles devenues une nouvelle forme de mémoire ?" },
              { href: "/comment-ca-marche", label: "Comment ça marche : du message vocal au souvenir" },
            ].map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="cgp-related ekko-serif"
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
