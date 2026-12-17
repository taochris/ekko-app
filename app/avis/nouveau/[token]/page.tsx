import Link from "next/link";
import type { Metadata } from "next";
import BlobBackground from "../../../components/BlobBackground";
import EkkoLogo from "../../../components/EkkoLogo";
import { findCapsuleByReviewToken, isValidReviewToken } from "../../../lib/reviews";
import ReviewForm from "./ReviewForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Donner mon avis — VOSEKKO", robots: { index: false, follow: false } };

export default async function NewReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = isValidReviewToken(token) ? await findCapsuleByReviewToken(token).catch(() => null) : null;
  const firstName = invite?.customerName.split(" ")[0] ?? "";

  return (
    <main style={{ position: "relative", minHeight: "100vh", background: "#0d0a0f", overflow: "hidden" }}>
      <BlobBackground variant="home" />
      <nav style={{ position: "relative", zIndex: 10, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "24px 32px" }}>
        <EkkoLogo size="md" />
        <Link href="/" style={{ fontFamily: "Georgia, serif", fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#c9a96e", textDecoration: "none" }}>
          ← Accueil
        </Link>
      </nav>
      <section style={{ position: "relative", zIndex: 10, maxWidth: 560, margin: "0 auto", padding: "24px 24px 80px", color: "#f0e8d8", fontFamily: "Georgia, serif" }}>
        <h1 style={{ fontWeight: 300, fontSize: "clamp(1.6rem, 4vw, 2.2rem)", margin: "0 0 10px", textAlign: "center" }}>Votre avis sur votre porte-clé</h1>
        {!invite ? (
          <p style={{ textAlign: "center", color: "rgba(240,232,216,0.7)", lineHeight: 1.7 }}>
            Ce lien n&apos;est pas valide. Si vous pensez qu&apos;il s&apos;agit d&apos;une erreur, écrivez-nous à vosekko@outlook.com.
          </p>
        ) : invite.alreadyReviewed ? (
          <p style={{ textAlign: "center", color: "rgba(240,232,216,0.7)", lineHeight: 1.7 }}>Vous avez déjà donné votre avis pour cette commande. Merci !</p>
        ) : (
          <>
            <p style={{ textAlign: "center", color: "rgba(240,232,216,0.7)", lineHeight: 1.7, margin: "0 0 28px" }}>
              {firstName ? `Merci ${firstName} ! ` : ""}Quelques mots suffisent. Votre avis sera relu avant publication.
            </p>
            <ReviewForm token={token} defaultName={firstName} />
          </>
        )}
      </section>
    </main>
  );
}
