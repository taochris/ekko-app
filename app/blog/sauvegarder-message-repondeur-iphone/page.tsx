import Link from "next/link";
import { buildEditorialJsonLd, buildEditorialMetadata, type EditorialConfig } from "../../lib/blogEditorial";
import { Bullets, EditorialShell, H2, Highlight, lnk, Note, P, Src, Steps } from "../../components/blog/EditorialArticle";

const CONFIG: EditorialConfig = {
  slug: "sauvegarder-message-repondeur-iphone",
  title: "Sauvegarder un message du répondeur iPhone | VOSEKKO",
  headline: "Comment sauvegarder un message vocal du répondeur sur iPhone ?",
  description: "Enregistrez un message de votre répondeur iPhone dans Fichiers et gardez une copie audio sur votre ordinateur, même si vous changez de téléphone.",
  keywords: ["sauvegarder un message du répondeur iPhone", "enregistrer un message vocal iPhone", "exporter la messagerie vocale iPhone", "messagerie vocale visuelle iPhone", "garder un message du répondeur"],
  section: "Guides pratiques",
  imageAlt: "Un smartphone posé sur une table en bois à côté d'une photo de famille encadrée.",
  published: "2026-12-10",
};

export const metadata = buildEditorialMetadata(CONFIG);

const b = (t: string) => <strong style={{ color: "#f3e3be" }}>{t}</strong>;

export default function SauvegarderRepondeurIphonePage() {
  return (
    <EditorialShell
      jsonLd={buildEditorialJsonLd(CONFIG)}
      h1={CONFIG.headline}
      dateLabel="Décembre 2026"
      readTime="5 min"
      heroSrc="/images/blog/sauvegarder-message-repondeur-iphone-hero.webp"
      imageAlt={CONFIG.imageAlt}
      mobileHeroPosition="60% 50%"
      ctaLabel="Créer un souvenir avec mes messages vocaux"
      related={[
        { href: "/blog/conserver-un-message-vocal", label: "Comment faire pour conserver un message vocal ?" },
        { href: "/blog/sauvegarder-message-repondeur-android", label: "Comment sauvegarder un message vocal du répondeur sur Android ?" },
        { href: "/blog/exporter-whatsapp-iphone-2026", label: "Comment exporter une conversation WhatsApp avec audios sur iPhone" },
      ]}
    >
      <P>Un « rappelle-moi quand tu rentres », un « bon anniversaire » chanté un peu faux… Certains messages du répondeur donnent envie d&apos;être gardés. Si le message apparaît dans l&apos;app Téléphone, ouvrez-le et touchez le bouton Partager (<Src href="https://support.apple.com/fr-fr/guide/iphone/iph003dae603/ios">Assistance Apple</Src>). Choisissez ensuite « Enregistrer dans Fichiers » si cette option s&apos;affiche (<Src href="https://assistance.orange.fr/mobile-tablette/tous-les-mobiles-et-tablettes/installer-et-utiliser/communiquer/utiliser-la-messagerie-vocale/la-messagerie-vocale-visuelle/comment-consulter-la-messagerie-vocale-visuelle-depuis-votre-iphone-sous-ios-_448081-977443">Assistance Orange</Src>). Vous pourrez alors réécouter la copie directement depuis Fichiers.</P>

      <H2>Enregistrer un message du répondeur dans Fichiers</H2>
      <Steps items={[
        <>Ouvrez l&apos;app {b("Téléphone")}.</>,
        <>Selon la présentation de l&apos;app, touchez {b("Appels")} puis filtrez sur {b("Messages vocaux")}, ou touchez l&apos;onglet {b("Messagerie")}.</>,
        <>Sélectionnez le message et touchez le bouton {b("Partager")}.</>,
        <>Si {b("Enregistrer dans Fichiers")} est proposé, choisissez un dossier et enregistrez le fichier.</>,
        <>Ouvrez la copie à son nouvel emplacement et écoutez-la. Renommez-la pour la retrouver facilement, par exemple « Mamie – anniversaire de juin ».</>,
      ]} />

      <H2>Que faire si le bouton Partager n&apos;apparaît pas ?</H2>
      <P>La messagerie vocale visuelle dépend de votre opérateur et de votre pays : elle n&apos;est pas disponible partout. Dans ce cas, Apple indique de toucher Messagerie et de suivre les instructions, ou d&apos;appeler votre messagerie depuis un autre téléphone. Apple ne décrit pas de bouton d&apos;export dans ce cas. Regardez alors ce que propose votre opérateur.</P>
      <Bullets items={[
        <><strong style={{ color: "#f3e3be" }}>Orange</strong> permet de sauvegarder un message reçu sur un ordinateur depuis l&apos;espace client : Vos services, Boîtes vocales, Messages reçus, puis Sauvegarder. <Src href="https://assistance.orange.fr/article/messagerie-vocale-mobile-888-sauvegarder-vos-messages-vocaux_966207">Assistance Orange</Src></>,
        <><strong style={{ color: "#f3e3be" }}>Free Mobile</strong> propose une notification par e-mail avec le message en pièce jointe au format .wav. L&apos;option concerne les nouveaux messages : elle ne récupère pas ceux déjà déposés. <Src href="https://assistance.free.fr/articles/940">Assistance Free</Src></>,
        <><strong style={{ color: "#f3e3be" }}>Autre opérateur</strong> : cherchez dans son espace client ou son application une option de téléchargement ou de partage.</>,
      ]} />
      <Note>
        <strong style={{ color: "#f3e3be" }}>Solution de dernier recours.</strong> Ni Apple ni les opérateurs ne la documentent. Si le message est encore écoutable et qu&apos;aucun export n&apos;existe, faites-le jouer sur le haut-parleur et enregistrez-le avec le dictaphone d&apos;un second appareil, dans une pièce calme. Réécoutez la copie jusqu&apos;au bout pour vérifier le début et la fin. La qualité dépendra des conditions d&apos;enregistrement.
      </Note>

      <H2>Combien de temps un message reste-t-il sur le répondeur ?</H2>
      <P>Pas indéfiniment. Apple précise que les messages sont conservés jusqu&apos;à ce que vous les supprimiez, ou que votre opérateur les efface s&apos;ils ne sont pas stockés dans iCloud. Dans certains pays ou certaines régions, les messages supprimés peuvent être définitivement effacés par l&apos;opérateur. Vos messages vocaux peuvent aussi être supprimés si vous changez de carte SIM. <Src href="https://support.apple.com/fr-fr/guide/iphone/iph003dae603/ios">Assistance Apple</Src></P>
      <P>Les durées varient selon l&apos;opérateur et le forfait. Chez Orange, par exemple, un message non sauvegardé est gardé 35 jours sur un forfait mobile (15 jours en prépayé), et un message sauvegardé depuis le mobile 14 jours (7 jours en prépayé). <Src href="https://assistance.orange.fr/article/messagerie-vocale-mobile-888-duree-de-conservation-de-vos-messages_45875">Assistance Orange</Src></P>
      <Highlight>Avant de changer de téléphone ou de carte SIM, exportez les messages que vous voulez garder.</Highlight>

      <H2>Garder plusieurs messages du répondeur au même endroit</H2>
      <P>Enregistrez les messages que vous souhaitez conserver un par un, puis rangez-les dans un même dossier. Avant de changer de téléphone, ouvrez les fichiers copiés sur votre ordinateur ou sur un disque externe : vous saurez ainsi que vous pouvez les écouter en dehors du répondeur. Notre guide <Link href="/blog/conserver-un-message-vocal" style={lnk}>pour conserver un message vocal</Link> détaille cette méthode de classement et de copie, aussi pour les vocaux reçus dans Messages ou sur WhatsApp.</P>
      <P>Un jour, vous aurez peut-être envie de réécouter d&apos;une traite plusieurs de ces messages. Avec VOSEKKO, vous importez les fichiers récupérés. Avec l&apos;option « Souvenirs intelligents », vous saisissez un mot ou un nom prononcé dans un vocal : VOSEKKO classe les messages importés par pertinence, vous les écoutez, puis vous ajoutez ceux que vous voulez réunir dans une <Link href="/numerique" style={lnk}>Vocapsule</Link>. Ce souvenir audio s&apos;écoute en version numérique ou s&apos;associe à un porte-clé personnalisé, accessible par QR code ou, en option, par NFC.</P>
    </EditorialShell>
  );
}
