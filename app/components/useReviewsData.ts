"use client";

import { useEffect, useState } from "react";

export interface ReviewsData {
  stats: { count: number; average: number };
  reviews: { id: string; rating: number; name: string; text: string; hasPhoto: boolean }[];
}

let cache: Promise<ReviewsData | null> | null = null;

export function useReviewsData(): ReviewsData | null {
  const [data, setData] = useState<ReviewsData | null>(null);
  useEffect(() => {
    cache ??= fetch("/api/avis/public").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let alive = true;
    cache.then((d) => alive && d && d.stats?.count > 0 && setData(d));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
