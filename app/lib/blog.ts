import type { Metadata } from "next";
import { SITE_URL } from "./site";

export type BlogArticle = {
  slug: string;
  tag: string;
  tagColor: string;
  title: string;
  excerpt: string;
  date: string;
  datePublished: string;
  readTime: string;
  category: "inspiration" | "guides";
};

export const ARTICLES: BlogArticle[] = [
  {
    slug: "conserver-un-message-vocal",
    tag: "Guide · Message vocal",
    tagColor: "#c9a96e",
    title: "Comment faire pour conserver un message vocal ?",
    excerpt: "Enregistrez vos messages vocaux reçus dans Messages ou sur WhatsApp sur iPhone, puis gardez-en une copie hors de votre téléphone.",
    date: "Décembre 2026",
    datePublished: "2026-12-10",
    readTime: "7 min",
    category: "guides",
  },
  {
    slug: "sauvegarder-message-repondeur-iphone",
    tag: "Guide · Répondeur iPhone",
    tagColor: "#9aa5b1",
    title: "Comment sauvegarder un message vocal du répondeur sur iPhone ?",
    excerpt: "Enregistrez un message de votre répondeur iPhone dans Fichiers et gardez une copie audio sur votre ordinateur, même si vous changez de téléphone.",
    date: "Décembre 2026",
    datePublished: "2026-12-10",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "sauvegarder-message-repondeur-android",
    tag: "Guide · Répondeur Android",
    tagColor: "#3ddc84",
    title: "Comment sauvegarder un message vocal du répondeur sur Android ?",
    excerpt: "Récupérez un message du répondeur Android avec l'app Téléphone ou les options de votre opérateur, puis gardez une copie du fichier audio.",
    date: "Décembre 2026",
    datePublished: "2026-12-10",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "cadeau-original-grands-parents",
    tag: "Cadeaux · Émotions",
    tagColor: "#c9a96e",
    title: "Quel cadeau original et touchant offrir à ses grands-parents ?",
    excerpt: "Offrez à vos grands-parents un cadeau original et touchant : les voix de toute leur famille, accessibles d'un simple geste grâce au NFC.",
    date: "Décembre 2026",
    datePublished: "2026-12-07",
    readTime: "5 min",
    category: "inspiration",
  },
  {
    slug: "cadeau-original-touchant",
    tag: "Idées cadeaux · Émotion",
    tagColor: "#c9a96e",
    title: "Quel cadeau original et touchant offrir à une personne que l'on aime ?",
    excerpt: "Et si le plus beau des cadeaux était un souvenir à revivre ? Découvrez des idées de cadeaux originaux, personnels et chargés d'émotions.",
    date: "Décembre 2026",
    datePublished: "2026-12-07",
    readTime: "4 min",
    category: "inspiration",
  },
  {
    slug: "flirter-selon-les-generations",
    tag: "Amour · Séduction",
    tagColor: "#e8637a",
    title: "Qu'est-ce que flirter selon les générations ?",
    excerpt: "Du bal au vocal, chaque époque a ses codes. Baby-boomers, Gen X, millennials, Gen Z — ce qui change, ce qui reste, et pourquoi la voix traverse toutes les générations.",
    date: "Mai 2026",
    datePublished: "2026-05-01",
    readTime: "8 min",
    category: "inspiration",
  },
  {
    slug: "conversations-numeriques-memoire-2026",
    tag: "Mémoire · Psychologie",
    tagColor: "#7b9ec9",
    title: "Nos conversations sont-elles devenues une nouvelle forme de mémoire ?",
    excerpt: "Mémoire autobiographique, esprit étendu, paradoxe de l'archive numérique… Ce que la recherche dit sur nos messages vocaux et pourquoi la voix garde une puissance que le texte ne peut pas transmettre.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "12 min",
    category: "inspiration",
  },
  {
    slug: "cadeau-pas-cher-couple-moins-10-euros",
    tag: "Idées cadeaux · Couple",
    tagColor: "#e8637a",
    title: "🎁 10 idées de cadeaux pas chers pour son ou sa chérie (moins de 10€ mais inoubliables)",
    excerpt: "Tu cherches un cadeau pour ton ou ta chérie sans exploser ton budget ? Les meilleurs cadeaux ne coûtent presque rien — ils sont juste plus personnels, plus vrais, plus marquants.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "inspiration",
  },
  {
    slug: "exporter-whatsapp-iphone-2026",
    tag: "Guide WhatsApp · iPhone",
    tagColor: "#25d366",
    title: "Comment exporter une conversation WhatsApp avec audios sur iPhone en 2026",
    excerpt: "Vos messages vocaux sont précieux. Voix d'un proche, fous rires entre amis, premiers mots d'amour — voici comment les récupérer et leur donner une vraie seconde vie.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "exporter-whatsapp-android-2026",
    tag: "Guide WhatsApp · Android",
    tagColor: "#25d366",
    title: "Comment exporter une conversation WhatsApp avec audios sur Android en 2026",
    excerpt: "Samsung, Xiaomi, Google, OnePlus… Ce guide concerne tous les smartphones Android. Récupérez vos messages vocaux et transformez-les en souvenir avec VOSEKKO.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-telegram-iphone-2026",
    tag: "Guide Telegram · iPhone",
    tagColor: "#2AABEE",
    title: "Comment exporter les audios d'une conversation Telegram sur iPhone en 2026",
    excerpt: "Telegram Desktop uniquement — pas Telegram Web. Tout comprendre pour récupérer vos vocaux depuis iPhone via ordinateur, et comment VOSEKKO simplifie la suite.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-telegram-android-2026",
    tag: "Guide Telegram · Android",
    tagColor: "#2AABEE",
    title: "Comment exporter les audios d'une conversation Telegram sur Android en 2026",
    excerpt: "Samsung, Xiaomi, Google… Telegram Desktop uniquement, pas Telegram Web. Le guide complet pour récupérer vos vocaux depuis Android via ordinateur.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-messenger-iphone-2026",
    tag: "Guide Messenger · iPhone",
    tagColor: "#0084ff",
    title: "Comment exporter les audios d'une conversation Messenger sur iPhone en 2026",
    excerpt: "Conversations classiques ou chiffrées E2E — deux méthodes très différentes. Tout comprendre pour retrouver vos vocaux Messenger et les transformer en souvenir.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "6 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-messenger-android-2026",
    tag: "Guide Messenger · Android",
    tagColor: "#0084ff",
    title: "Comment exporter les audios d'une conversation Messenger sur Android en 2026",
    excerpt: "Samsung, Xiaomi, Google… Conversations classiques ou chiffrées E2E — les deux méthodes expliquées pas à pas pour récupérer vos vocaux Messenger.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "6 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-instagram-iphone-2026",
    tag: "Guide Instagram · iPhone",
    tagColor: "#e1306c",
    title: "Comment exporter les audios d'une conversation Instagram sur iPhone en 2026",
    excerpt: "Instagram ne permet pas d'exporter une conversation directement. Voici comment récupérer vos audios via l'archive Meta, et comment VOSEKKO simplifie toute cette étape.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
  {
    slug: "exporter-audios-instagram-android-2026",
    tag: "Guide Instagram · Android",
    tagColor: "#e1306c",
    title: "Comment exporter les audios d'une conversation Instagram sur Android en 2026",
    excerpt: "Samsung, Xiaomi, Google… La méthode officielle Meta expliquée pas à pas. Et comment VOSEKKO vous aide à retrouver facilement vos audios dans l'archive.",
    date: "Avril 2026",
    datePublished: "2026-04-01",
    readTime: "5 min",
    category: "guides",
  },
];

const OG_IMAGE = `${SITE_URL}/images/produit/formats_differents.png`;

export function buildArticleMetadata(slug: string): Metadata {
  const a = ARTICLES.find((x) => x.slug === slug);
  if (!a) return {};
  const title = `${a.title.replace(/^🎁\s*/, "")} | VOSEKKO`;
  const url = `${SITE_URL}/blog/${a.slug}`;
  return {
    title,
    description: a.excerpt,
    alternates: { canonical: `/blog/${a.slug}` },
    openGraph: {
      type: "article",
      siteName: "VOSEKKO",
      locale: "fr_FR",
      url,
      title,
      description: a.excerpt,
      publishedTime: a.datePublished,
      images: [{ url: OG_IMAGE, alt: a.title }],
    },
    twitter: { card: "summary_large_image", title, description: a.excerpt, images: [OG_IMAGE] },
  };
}

export function buildArticleJsonLd(slug: string) {
  const a = ARTICLES.find((x) => x.slug === slug);
  if (!a) return null;
  const url = `${SITE_URL}/blog/${a.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: a.title.replace(/^🎁\s*/, ""),
    description: a.excerpt,
    datePublished: a.datePublished,
    inLanguage: "fr-FR",
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    image: [OG_IMAGE],
    author: { "@type": "Organization", name: "VOSEKKO", url: SITE_URL },
    publisher: {
      "@type": "Organization",
      name: "VOSEKKO",
      url: SITE_URL,
      logo: { "@type": "ImageObject", url: `${SITE_URL}/vosekko-logo.png` },
    },
  };
}
