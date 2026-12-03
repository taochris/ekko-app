"use client";
import { useEffect, useState } from "react";
import {
  buildDefaultPublicPricingSnapshot,
  formatEurFromCents,
  PublicPricingSnapshot,
} from "./pricingTypes";

let cachedSnapshot: PublicPricingSnapshot | null = null;
let inflightPromise: Promise<PublicPricingSnapshot> | null = null;

async function fetchPricingSnapshot(force = false): Promise<PublicPricingSnapshot> {
  if (!force && cachedSnapshot) return cachedSnapshot;
  if (!force && inflightPromise) return inflightPromise;
  inflightPromise = fetch("/api/pricing", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PublicPricingSnapshot;
      cachedSnapshot = data;
      return data;
    })
    .catch(() => cachedSnapshot ?? buildDefaultPublicPricingSnapshot())
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
}

export function invalidateClientPricingCache() {
  cachedSnapshot = null;
}

export function usePricing() {
  const [snapshot, setSnapshot] = useState<PublicPricingSnapshot>(
    () => cachedSnapshot ?? buildDefaultPublicPricingSnapshot()
  );

  useEffect(() => {
    let mounted = true;
    fetchPricingSnapshot(true).then((data) => {
      if (mounted) setSnapshot(data);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const refresh = async () => {
    const next = await fetchPricingSnapshot(true);
    setSnapshot(next);
    return next;
  };

  return {
    snapshot,
    skus: snapshot.skus,
    formatEurFromCents,
    refresh,
  };
}
