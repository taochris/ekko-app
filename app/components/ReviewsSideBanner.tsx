"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ReviewStars, formatAverage } from "./ReviewStars";
import { useReviewsData } from "./useReviewsData";

const VISIBLE_ON = new Set(["/", "/produit", "/faq", "/comment-ca-marche"]);

export default function ReviewsSideBanner() {
  const pathname = usePathname();
  const data = useReviewsData();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const count = data?.reviews.length ?? 0;

  useEffect(() => {
    if (!open || count < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % count), 7000);
    return () => clearInterval(t);
  }, [open, count]);

  if (!data || !VISIBLE_ON.has(pathname)) return null;
  const review = data.reviews[index % data.reviews.length];
  const text = review.text.length > 220 ? review.text.slice(0, 220).trimEnd() + "…" : review.text;

  return (
    <aside
      aria-label="Avis clients"
      style={{
        position: "fixed", right: 0, top: "50%", transform: "translateY(-50%)", zIndex: 900,
        display: "flex", alignItems: "stretch", fontFamily: "Georgia, serif",
      }}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          writingMode: "vertical-rl", background: "#c9a96e", color: "#0d0a0f", border: "none", cursor: "pointer",
          padding: "16px 9px", borderRadius: open ? "0" : "12px 0 0 12px", fontSize: 13, fontWeight: 700,
          letterSpacing: "0.08em", fontFamily: "inherit",
        }}
      >
        ★ {formatAverage(data.stats.average)} · {data.stats.count} avis
      </button>
      {open && (
        <div
          style={{
            width: "min(300px, 78vw)", background: "rgba(20,16,24,0.97)", border: "1px solid rgba(201,169,110,0.3)",
            borderRight: "none", padding: "18px 18px 14px", color: "#f0e8d8", boxShadow: "-8px 0 30px rgba(0,0,0,0.45)",
          }}
        >
          {review.hasPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/avis/photo/${review.id}`}
              alt={`Photo de l'avis de ${review.name}`}
              style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 10, marginBottom: 12 }}
            />
          )}
          <ReviewStars value={review.rating} size={16} />
          <p style={{ margin: "10px 0", fontSize: 14, lineHeight: 1.6, fontStyle: "italic", color: "rgba(240,232,216,0.9)" }}>« {text} »</p>
          <p style={{ margin: "0 0 12px", fontSize: 12, color: "#c9a96e" }}>{review.name}</p>
          <a href="/avis" style={{ fontSize: 12, color: "#c9a96e", textDecoration: "underline", textUnderlineOffset: 3 }}>
            Voir tous les avis
          </a>
        </div>
      )}
    </aside>
  );
}
