export function ReviewStars({ value, size = 16 }: { value: number; size?: number }) {
  const full = Math.round(value * 2) / 2;
  return (
    <span aria-label={`${value.toFixed(1).replace(".", ",")} sur 5`} style={{ display: "inline-flex", gap: 2, lineHeight: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = full >= i ? 1 : full >= i - 0.5 ? 0.5 : 0;
        return (
          <span key={i} aria-hidden style={{ position: "relative", fontSize: size, color: "rgba(201,169,110,0.25)" }}>
            ★
            <span style={{ position: "absolute", left: 0, top: 0, width: `${fill * 100}%`, overflow: "hidden", color: "#c9a96e" }}>★</span>
          </span>
        );
      })}
    </span>
  );
}

export function formatAverage(avg: number): string {
  return avg.toFixed(1).replace(".", ",");
}
