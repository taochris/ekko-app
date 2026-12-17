"use client";

import { ReviewStars, formatAverage } from "./ReviewStars";
import { useReviewsData } from "./useReviewsData";

export default function ReviewsSummary({ align = "center" }: { align?: "center" | "left" }) {
  const data = useReviewsData();
  if (!data) return null;
  const { count, average } = data.stats;
  return (
    <a
      href="/avis"
      style={{
        display: "inline-flex", alignItems: "center", gap: 10, textDecoration: "none",
        fontFamily: "Georgia, serif", fontSize: 14, color: "rgba(240,232,216,0.85)",
        justifyContent: align === "center" ? "center" : "flex-start", margin: "0 0 16px",
      }}
    >
      <ReviewStars value={average} size={18} />
      <span style={{ color: "#f0e8d8", fontWeight: 600 }}>{formatAverage(average)}</span>
      <span style={{ textDecoration: "underline", textUnderlineOffset: 3, color: "#c9a96e" }}>
        {count} avis client{count > 1 ? "s" : ""}
      </span>
    </a>
  );
}
