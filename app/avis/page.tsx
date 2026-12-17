import Link from "next/link";
import type { Metadata } from "next";
import BlobBackground from "../components/BlobBackground";
import EkkoLogo from "../components/EkkoLogo";
import { ReviewStars, formatAverage } from "../components/ReviewStars";
import { computeStats, getApprovedReviews } from "../lib/reviews";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Avis clients — VOSEKKO",
  description: "Les avis de nos clients sur les porte-clés audio VOSEKKO. Avis relus avant publication.",
  alternates: { canonical: "/avis" },
};

const dateFmt = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

export default async function AvisPage() {
  const reviews = await getApprovedReviews(200);
  const stats = computeStats(reviews);

  return (
    <main style={{ position: "relative", minHeight: "100vh", background: "#0d0a0f", overflow: "hidden" }}>
      <BlobBackground variant="home" />
      <nav style={{ position: "relative", zIndex: 10, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "24px 32px" }}>
        <EkkoLogo size="md" />
        <Link href="/produit" style={{ fontFamily: "Georgia, serif", fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#c9a96e", textDecoration: "none" }}>
          ← Le porte-clé
        </Link>
      </nav>
      <section style={{ position: "relative", zIndex: 10, maxWidth: 820, margin: "0 auto", padding: "24px 24px 80px", color: "#f0e8d8", fontFamily: "Georgia, serif" }}>
        <h1 style={{ fontWeight: 300, fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "0 0 28px", textAlign: "center" }}>Avis clients</h1>

        {stats.count === 0 ? (
          <p style={{ textAlign: "center", color: "rgba(240,232,216,0.7)" }}>Les premiers avis arrivent bientôt.</p>
        ) : (
          <>
            <div style={{ display: "flex", gap: 32, flexWrap: "wrap", justifyContent: "center", alignItems: "center", padding: 24, border: "1px solid rgba(201,169,110,0.2)", borderRadius: 18, background: "rgba(201,169,110,0.05)", marginBottom: 32 }}>
              <div style={{ textAlign: "center" }}>
                <p style={{ margin: 0, fontSize: 48, lineHeight: 1 }}>{formatAverage(stats.average)}</p>
                <div style={{ margin: "8px 0 4px" }}><ReviewStars value={stats.average} size={22} /></div>
                <p style={{ margin: 0, fontSize: 13, color: "rgba(240,232,216,0.6)" }}>{stats.count} avis</p>
              </div>
              <div style={{ minWidth: 220, flex: "0 1 320px" }}>
                {([5, 4, 3, 2, 1] as const).map((n) => (
                  <div key={n} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, margin: "4px 0" }}>
                    <span style={{ width: 40, color: "#c9a96e" }}>{n} ★</span>
                    <span style={{ flex: 1, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                      <span style={{ display: "block", height: "100%", width: `${(stats.distribution[n] / stats.count) * 100}%`, background: "#c9a96e" }} />
                    </span>
                    <span style={{ width: 28, textAlign: "right", color: "rgba(240,232,216,0.6)" }}>{stats.distribution[n]}</span>
                  </div>
                ))}
              </div>
            </div>

            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 16 }}>
              {reviews.map((r) => (
                <li key={r.id} style={{ padding: 20, border: "1px solid rgba(201,169,110,0.15)", borderRadius: 16, background: "rgba(20,16,24,0.7)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <ReviewStars value={r.rating} size={18} />
                    <span style={{ fontSize: 12, color: "rgba(240,232,216,0.45)" }}>{dateFmt.format(new Date(r.createdAt))}</span>
                  </div>
                  <p style={{ margin: "12px 0", fontSize: 15, lineHeight: 1.75, whiteSpace: "pre-line", color: "rgba(240,232,216,0.9)" }}>{r.text}</p>
                  {r.hasPhoto && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/avis/photo/${r.id}`} alt={`Photo de ${r.name}`} loading="lazy" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 12, margin: "4px 0 12px", display: "block" }} />
                  )}
                  <p style={{ margin: 0, fontSize: 13, color: "#c9a96e" }}>{r.name} · achat vérifié</p>
                </li>
              ))}
            </ul>
          </>
        )}
        <p style={{ marginTop: 32, textAlign: "center", fontSize: 12, color: "rgba(240,232,216,0.4)", lineHeight: 1.7 }}>
          Seuls les clients ayant reçu un porte-clé peuvent laisser un avis, via un lien personnel envoyé par e-mail. Chaque avis est relu avant publication ; seuls les contenus insultants, hors sujet ou illicites sont écartés, quelle que soit la note.
        </p>
      </section>
    </main>
  );
}
