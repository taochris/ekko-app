import Link from "next/link";
import { buildEditorialJsonLd, buildEditorialMetadata, type EditorialConfig } from "../../lib/blogEditorial";
import { Bullets, EditorialShell, H2, lnk, Note, P, Src, Steps } from "../../components/blog/EditorialArticle";

const CONFIG: EditorialConfig = {
  slug: "sauvegarder-message-repondeur-android",
  title: "Sauvegarder un message du répondeur Android | VOSEKKO",
  headline: "Comment sauvegarder un message vocal du répondeur sur Android ?",
  description: "Récupérez un message du répondeur Android avec l’app Téléphone ou les options de votre opérateur, puis gardez une copie du fichier audio.",
  keywords: ["sauvegarder un message du répondeur Android", "exporter la messagerie vocale Android", "enregistrer un message vocal Android", "messagerie vocale visuelle Android", "garder un message du répondeur"],
  section: "Guides pratiques",
  imageAlt: "Une main tient un smartphone près d'un ordinateur portable, dans un bureau éclairé à la lueur d'une lampe, pour évoquer la sauvegarde de fichiers.",
  published: "2026-12-10",
};

export const metadata = buildEditorialMetadata(CONFIG);

const b = (t: string) => <strong style={{ color: "#f3e3be" }}>{t}</strong>;
const GOOGLE = "https://support.google.com/phoneapp/answer/2811844?hl=fr";

export default function SauvegarderRepondeurAndroidPage() {
  return (
    <EditorialShell
      jsonLd={buildEditorialJsonLd(CONFIG)}
      h1={CONFIG.headline}
      dateLabel="Décembre 2026"
      readTime="5 min"
      heroSrc="/images/blog/sauvegarder-message-repondeur-android-hero.webp"
      imageAlt={CONFIG.imageAlt}
      mobileHeroPosition="55% 50%"
      ctaLabel="Créer un souvenir avec mes messages vocaux"
      related={[
        { href: "/blog/conserver-un-message-vocal", label: "Comment faire pour conserver un message vocal ?" },
        { href: "/blog/sauvegarder-message-repondeur-iphone", label: "Comment sauvegarder un message vocal du répondeur sur iPhone ?" },
        { href: "/blog/exporter-whatsapp-android-2026", label: "Comment exporter une conversation WhatsApp avec audios sur Android" },
      ]}
    >
      <P>Si votre répondeur affiche la liste des messages dans l&apos;app Téléphone, ouvrez le vocal et cherchez une option de partage. Avec l&apos;app Téléphone de Google, elle s&apos;appelle « Envoyer à ». Si vous consultez vos messages en appelant le répondeur, les possibilités d&apos;export dépendent de votre opérateur. <Src href={GOOGLE}>Aide de l&apos;app Téléphone de Google</Src></P>

      <H2>Exporter un message avec l&apos;app Téléphone de Google</H2>
      <Steps items={[
        <>Ouvrez {b("Téléphone")} et appuyez sur {b("Messagerie vocale")} en bas de l&apos;écran. Si vous ne trouvez pas cet onglet, c&apos;est que la liste n&apos;est pas disponible chez votre opérateur : passez à la section suivante.</>,
        "Développez le message que vous souhaitez garder.",
        <>Appuyez sur {b("Envoyer à")}, puis choisissez une application qui vous permet de conserver le fichier, par exemple votre application de stockage habituelle.</>,
        "Ouvrez le fichier depuis sa nouvelle destination et écoutez-le pour vérifier que la copie fonctionne.",
      ]} />
      <P><Src href={GOOGLE}>Aide de l&apos;app Téléphone de Google</Src></P>
      <Note>
        <strong style={{ color: "#f3e3be" }}>Avant de toucher aux réglages.</strong> Lorsque vous utilisez l&apos;appli de messagerie vocale de votre opérateur, Google indique que la messagerie vocale visuelle de son app Téléphone est désactivée, pour éviter un conflit. Cherchez alors le message dans l&apos;application où vous l&apos;écoutez habituellement. Et si vous désactivez la messagerie vocale visuelle, les enregistrements sont supprimés de l&apos;app Téléphone, même si votre opérateur peut en conserver une copie. Exportez donc vos messages avant. <Src href={GOOGLE}>Aide Google</Src>
      </Note>

      <H2>Récupérer le vocal via votre opérateur</H2>
      <Bullets items={[
        <><strong style={{ color: "#f3e3be" }}>Orange</strong> permet de sauvegarder un message depuis son espace client sur ordinateur : dans la rubrique des boîtes vocales, sélectionnez le message reçu et lancez la sauvegarde. La touche 2 au 888 conserve le message sur le répondeur pendant une durée limitée (7 ou 14 jours selon le forfait). Le téléchargement sur ordinateur, lui, vous donne une copie du fichier. <Src href="https://assistance.orange.fr/article/messagerie-vocale-mobile-888-sauvegarder-vos-messages-vocaux_966207">Assistance Orange</Src></>,
        <><strong style={{ color: "#f3e3be" }}>Free Mobile</strong> permet d&apos;activer l&apos;envoi des nouveaux messages en pièce jointe .wav. L&apos;option se règle dans Mon forfait mobile, Messagerie vocale, puis Notification. Elle ne concerne pas les messages déjà laissés. <Src href="https://assistance.free.fr/articles/940">Assistance Free</Src></>,
        <><strong style={{ color: "#f3e3be" }}>Autre opérateur</strong> : vérifiez si son application ou son espace client permet de partager ou de télécharger le message.</>,
      ]} />
      <Note>
        <strong style={{ color: "#f3e3be" }}>Solution de dernier recours.</strong> Ni Google ni les opérateurs ne la documentent. Si vous pouvez encore écouter le message sans avoir d&apos;option d&apos;export, faites-le jouer sur le haut-parleur et enregistrez-le avec le dictaphone d&apos;un second appareil. Réécoutez le résultat et gardez une copie en dehors du téléphone.
      </Note>

      <H2>Et si vous avez changé de téléphone ?</H2>
      <P>Google indique que, si la messagerie vocale ne s&apos;affiche pas dans l&apos;app Téléphone d&apos;un nouvel appareil, vous pouvez ne pas recevoir les notifications ou recevoir des SMS illisibles de votre opérateur. Demandez à l&apos;opérateur de rétablir un service de messagerie vocale de base, puis vérifiez dans Paramètres, Messagerie vocale, Paramètres avancés, Service, que l&apos;option « Votre opérateur » est sélectionnée. <Src href={GOOGLE}>Aide Google</Src></P>

      <H2>Que faire quand on a plusieurs vocaux à garder ?</H2>
      <P>Vous avez peut-être trois messages d&apos;une même personne, laissés à des années d&apos;intervalle. Rangez-les dans un dossier, ajoutez une date ou quelques mots à chaque nom de fichier, et gardez une copie sur votre ordinateur ou un disque externe. Notre guide <Link href="/blog/conserver-un-message-vocal" style={lnk}>pour conserver un message vocal</Link> détaille cette méthode, aussi pour les vocaux reçus par message ou sur WhatsApp.</P>
      <P>Pour les écouter à la suite ou les faire découvrir à quelqu&apos;un, vous pouvez ensuite les importer dans VOSEKKO. Avec l&apos;option « Souvenirs intelligents », vous saisissez un mot ou un nom prononcé dans un vocal : VOSEKKO classe les messages importés par pertinence, vous les écoutez, puis vous ajoutez ceux que vous voulez réunir dans une <Link href="/numerique" style={lnk}>Vocapsule</Link>. Ce souvenir audio s&apos;écoute en version numérique ou s&apos;associe à un porte-clé personnalisé, accessible par QR code ou, en option, par NFC.</P>
    </EditorialShell>
  );
}
