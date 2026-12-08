import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import BlobBackground from "../../components/BlobBackground";
import { SITE_URL } from "../../lib/site";

const accent = "#c9a96e";
const SITE = SITE_URL;
const URL = `${SITE}/blog/cadeau-original-touchant`;
const TITLE = "Quel cadeau original et touchant offrir à un proche ? | VOSEKKO";
const H1 = "Quel cadeau original et touchant offrir à une personne que l'on aime ?";
const DESCRIPTION = "Et si le plus beau des cadeaux était un souvenir à revivre ? Découvrez des idées de cadeaux originaux, personnels et chargés d'émotions.";
const IMAGE_ALT = "Une femme émue réécoute les messages vocaux précieux d'une personne aimée sur son téléphone.";
const OG_IMAGE = `${SITE}/images/blog/cadeau-original-touchant-og.webp`;
const PUBLISHED = "2026-12-07";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: {
    type: "article",
    url: URL,
    siteName: "VOSEKKO",
    locale: "fr_FR",
    title: TITLE,
    description: DESCRIPTION,
    publishedTime: PUBLISHED,
    images: [{ url: OG_IMAGE, width: 1024, height: 576, alt: IMAGE_ALT }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  headline: H1,
  alternativeHeadline: "Et si le plus beau des cadeaux était déjà dans votre téléphone ?",
  description: DESCRIPTION,
  image: [OG_IMAGE],
  inLanguage: "fr-FR",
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

const navBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(243,227,190,0.88)",
  fontSize: 12, fontWeight: 600, letterSpacing: "0.16em", textTransform: "uppercase",
};

export default function CadeauOriginalTouchantPage() {
  return (
    <div className="relative min-h-screen overflow-hidden" style={{ background: "#0d0a0f" }}>
      <style>{`
        .cot-nav:hover { background: rgba(201,169,110,0.12) !important; color: rgba(201,169,110,0.9) !important; }
        .cot-cta:hover { transform: translateY(-2px); box-shadow: 0 10px 34px rgba(201,169,110,0.35); }
        .cot-img { position: absolute; top: 0; right: 0; bottom: 0; width: 64%; -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 35%); mask-image: linear-gradient(90deg, transparent 0%, #000 35%); }
        .cot-shade { background: linear-gradient(90deg, rgba(13,10,15,0.9) 0%, rgba(13,10,15,0.55) 50%, rgba(13,10,15,0) 75%), linear-gradient(0deg, #0d0a0f 0%, rgba(13,10,15,0) 40%); }
        .cot-text { padding-top: 11rem; }
        @media (max-width: 767px) {
          .cot-header { min-height: 0 !important; }
          .cot-img { inset: 0 0 auto 0; width: 100%; height: 470px; -webkit-mask-image: none; mask-image: none; }
          .cot-img img { object-position: 45% 30% !important; }
          .cot-shade { background: linear-gradient(180deg, rgba(13,10,15,0.55) 0%, rgba(13,10,15,0) 22%), linear-gradient(0deg, #0d0a0f 0%, #0d0a0f 40%, rgba(13,10,15,0) 68%); }
          .cot-text { padding-top: 440px; }
        }
        .cot-related:hover { border-color: ${accent}50 !important; background: rgba(201,169,110,0.05) !important; }
      `}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <BlobBackground variant="deuil" />

      <nav className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-5 md:px-14 md:py-7">
        <Link href="/" aria-label="VOSEKKO — accueil">
          <img src="/vosekko-logo.png" alt="VOSEKKO" style={{ height: 120, width: "auto", objectFit: "contain", mixBlendMode: "screen" }} />
        </Link>
        <Link href="/blog" className="cot-nav ekko-serif text-sm px-4 py-2 rounded-full transition-all duration-200" style={navBtn}>
          ← Blog
        </Link>
      </nav>

      <header className="cot-header relative z-10" style={{ minHeight: "min(88vh, 720px)", display: "flex", alignItems: "flex-end" }}>
        <div className="cot-img">
          <Image
            src="/images/blog/cadeau-original-touchant-hero.webp"
            alt={IMAGE_ALT}
            fill
            priority
            sizes="100vw"
            style={{ objectFit: "cover", objectPosition: "50% 30%" }}
          />
        </div>
        <div aria-hidden className="cot-shade" style={{ position: "absolute", inset: 0 }} />
        <div className="cot-text relative px-6 pb-14 md:pb-20 w-full max-w-3xl mx-auto md:mx-0 md:ml-[max(3.5rem,calc((100vw-72rem)/2))]">
          <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: accent, marginBottom: 22 }}>
            Article de blog <span style={{ color: "rgba(240,232,216,0.4)", letterSpacing: "0.1em", marginLeft: 10 }}>· Décembre 2026 · 4 min de lecture</span>
          </p>
          <h1 className="ekko-serif" style={{ fontSize: "clamp(30px, 6vw, 52px)", fontWeight: 400, color: "#f3e3be", lineHeight: 1.2, marginBottom: 24 }}>
            {H1}
          </h1>
          <div style={{ width: 56, height: 2, background: accent, marginBottom: 22 }} />
          <p className="ekko-serif" style={{ fontSize: "clamp(18px, 3.5vw, 24px)", fontStyle: "italic", color: "rgba(240,232,216,0.85)", lineHeight: 1.5, margin: 0, maxWidth: 520 }}>
            Et si le plus beau des cadeaux était déjà dans votre téléphone ?
          </p>
        </div>
      </header>

      <main className="relative z-10 px-6 pb-32 pt-12 max-w-2xl mx-auto">
        <article>
          <P>Lorsqu&apos;on souhaite faire plaisir à une personne qui compte énormément pour nous, on cherche souvent quelque chose d&apos;extraordinaire.</P>
          <P>Un voyage à l&apos;autre bout du monde, un week-end romantique, un bijou, un restaurant exceptionnel ou une expérience insolite.</P>
          <P>Nous sommes prêts à parcourir des milliers de kilomètres, à dépenser des centaines d&apos;euros et à passer des heures à chercher le cadeau parfait.</P>
          <Highlight>Pourtant, certains de nos souvenirs les plus précieux se trouvent peut-être déjà à quelques centimètres de nous, dans notre téléphone.</Highlight>
          <P>Un éclat de rire. Une déclaration d&apos;amour. Un message rassurant. Une plaisanterie que seuls deux êtres peuvent comprendre. La voix d&apos;une personne qui nous est chère.</P>

          <H2>Qu&apos;est-ce qui rend un cadeau réellement touchant ?</H2>
          <P>Ce n&apos;est pas nécessairement son prix, sa rareté ou sa taille.</P>
          <P>C&apos;est souvent sa capacité à raconter quelque chose de personnel.</P>
          <P>Un cadeau devient unique lorsqu&apos;il évoque une histoire commune, rappelle un moment de bonheur ou permet d&apos;exprimer des sentiments que l&apos;on ne sait pas toujours formuler.</P>
          <P>Pour trouver un cadeau original et émotionnel, plusieurs possibilités s&apos;offrent à vous :</P>
          <ul className="ekko-serif" style={{ listStyle: "none", padding: 0, margin: "0 0 28px" }}>
            {[
              "Organiser un voyage dans un lieu chargé de souvenirs.",
              "Créer un album de photographies retraçant votre histoire.",
              "Écrire une lettre racontant ce que cette personne représente pour vous.",
              "Préparer une surprise réunissant ses proches.",
              "Rassembler les messages vocaux qui ont marqué votre relation.",
            ].map((t) => (
              <li key={t} style={{ position: "relative", paddingLeft: 30, marginBottom: 14, fontSize: 18, lineHeight: 1.7, color: "rgba(240,232,216,0.88)" }}>
                <span aria-hidden style={{ position: "absolute", left: 4, top: 12, width: 8, height: 8, borderRadius: "50%", background: accent }} />
                {t}
              </li>
            ))}
          </ul>
          <P>Cette dernière idée est encore peu connue. Pourtant, elle offre une manière particulièrement intime de revivre des moments partagés.</P>

          <H2>Pourquoi pense-t-on si rarement à offrir des souvenirs vocaux ?</H2>
          <P>Nous prenons naturellement des photographies pour conserver les moments importants de notre vie.</P>
          <P>Nous les imprimons, les encadrons et les réunissons dans des albums.</P>
          <P>Mais qu&apos;en est-il des voix ?</P>
          <P>Depuis plusieurs années, nos <Link href="/blog/conversations-numeriques-memoire-2026" style={lnk}>conversations numériques</Link> contiennent une quantité considérable de souvenirs sonores. Des messages envoyés spontanément, des conversations du quotidien, des mots d&apos;amour, des encouragements et des fous rires.</P>
          <P>Ces enregistrements n&apos;ont pas été préparés pour devenir des souvenirs. C&apos;est précisément ce qui fait leur authenticité.</P>
          <P>Ils témoignent de nos relations telles qu&apos;elles étaient réellement.</P>

          <H2>Un cadeau qui permet de revivre une émotion</H2>
          <P>Un voyage se termine. Un bouquet finit par faner. Mais un souvenir sonore peut être réécouté chaque fois que l&apos;on en ressent l&apos;envie.</P>
          <P>Imaginez offrir à votre partenaire un cadeau réunissant vos premières déclarations d&apos;amour, vos conversations les plus drôles et les messages qui ont marqué votre histoire.</P>
          <P>Imaginez offrir à votre mère les voix de ses enfants, réunies dans un même souvenir.</P>
          <P>Imaginez pouvoir retrouver le rire d&apos;un grand-parent au détour d&apos;un ancien message vocal.</P>
          <P>Il ne s&apos;agit pas de remplacer les autres cadeaux, mais d&apos;offrir quelque chose de différent : la possibilité de revivre une émotion authentique.</P>

          <H2>Comment retrouver les messages vocaux les plus précieux ?</H2>
          <P>Le principal obstacle est souvent le temps nécessaire pour retrouver ces enregistrements.</P>
          <P>Des années de conversations <Link href="/blog/exporter-whatsapp-iphone-2026" style={lnk}>WhatsApp</Link>, <Link href="/blog/exporter-audios-messenger-iphone-2026" style={lnk}>Messenger</Link> ou <Link href="/blog/exporter-audios-telegram-iphone-2026" style={lnk}>Telegram</Link> peuvent contenir des centaines de messages vocaux. Il devient alors difficile de retrouver ceux qui mériteraient d&apos;être conservés.</P>
          <P>C&apos;est autour de cette difficulté qu&apos;est né <Link href="/" style={lnk}>VOSEKKO</Link> : faciliter la recherche et la sélection de souvenirs sonores parmi les fichiers importés, puis permettre de les réunir dans une collection audio personnalisée.</P>
          <P>L&apos;intelligence artificielle peut ainsi être mise au service de nos émotions, en nous aidant à retrouver des moments humains que nous avions parfois oubliés.</P>

          <H2>Offrir plusieurs souvenirs plutôt qu&apos;un seul message</H2>
          <P>Avec VOSEKKO, vous pouvez réunir plusieurs messages vocaux, ajouter vos propres enregistrements et construire une véritable histoire sonore.</P>
          <P>Cette collection, appelée <Link href="/numerique" style={lnk}>Vocapsule</Link>, peut être conservée sous forme numérique ou associée à un <Link href="/produit" style={lnk}>porte-clé personnalisé</Link> muni d&apos;un QR code et, en option, d&apos;une puce NFC.</P>
          <P>Un simple geste suffit alors pour retrouver les voix et les moments que vous avez choisis de transmettre.</P>
          <Highlight>Ce n&apos;est plus simplement un objet personnalisé. C&apos;est un cadeau qui porte votre histoire.</Highlight>

          <H2>Et si la technologie nous rapprochait de ceux que nous aimons ?</H2>
          <P>On entend souvent dire que l&apos;intelligence artificielle risque de nous éloigner les uns des autres.</P>
          <P>Nous avons choisi une autre direction.</P>
          <P>Utiliser la technologie non pas pour fabriquer des émotions artificielles, mais pour retrouver celles que nous avons réellement vécues.</P>
          <P>Les véritables voix. Les véritables rires. Les véritables souvenirs.</P>
          <Highlight>
            Parce que les plus beaux cadeaux ne sont pas toujours les plus chers.<br />
            Ce sont parfois ceux que l&apos;on retrouve.
          </Highlight>

          <div style={{ marginTop: 64, padding: "44px 28px", textAlign: "center", borderTop: `1px solid ${accent}30`, borderBottom: `1px solid ${accent}30` }}>
            <p className="ekko-serif" style={{ fontSize: "clamp(18px, 4vw, 22px)", fontWeight: 600, color: "#f3e3be", lineHeight: 1.5, margin: "0 0 30px" }}>
              VOSEKKO — Retrouvez, rassemblez et offrez les voix qui comptent.
            </p>
            <Link
              href="/produit"
              className="cot-cta ekko-serif"
              style={{ display: "inline-block", padding: "15px 38px", borderRadius: 50, background: `linear-gradient(135deg, ${accent}, #a8854a)`, color: "#0d0a0f", fontSize: 14, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", textDecoration: "none", transition: "transform 0.2s, box-shadow 0.2s" }}
            >
              Créer mon souvenir audio
            </Link>
          </div>

          <aside aria-label="Articles à lire aussi" style={{ marginTop: 64 }}>
            <p className="ekko-serif" style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", color: `${accent}90`, marginBottom: 18 }}>À lire aussi</p>
            {[
              { href: "/blog/cadeau-pas-cher-couple-moins-10-euros", label: "10 idées de cadeaux pas chers pour son ou sa chérie" },
              { href: "/blog/flirter-selon-les-generations", label: "Qu'est-ce que flirter selon les générations ?" },
              { href: "/blog/conversations-numeriques-memoire-2026", label: "Nos conversations sont-elles devenues une nouvelle forme de mémoire ?" },
            ].map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="cot-related ekko-serif"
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
