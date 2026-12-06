export type SkuId =
  | "porte_clef_qr"
  | "porte_clef_nfc"
  | "numerique_7j"
  | "numerique_1an"
  | "numerique_2ans"
  | "option_smart";

export interface ScheduledSale {
  enabled: boolean;
  type: "amount" | "percent"; // "amount" = réduction en centimes, "percent" = % (ex: 15)
  value: number;
  startsAt: string; // ISO 8601 UTC
  endsAt: string;   // ISO 8601 UTC
  label?: string;
}

export interface SkuPricingConfig {
  id: SkuId;
  name: string;
  category: "porteClef" | "numerique" | "option";
  basePriceCents: number;
  scheduledSale?: ScheduledSale | null;
  updatedAt: string;
}

export interface PricingConfigDoc {
  version: number; // incrémenté à chaque modification transactionnelle
  skus: Record<SkuId, SkuPricingConfig>;
  updatedAt: string;
  updatedBy?: string;
}

export interface ResolvedSkuPrice {
  id: SkuId;
  name: string;
  category: "porteClef" | "numerique" | "option";
  basePriceCents: number;
  effectivePriceCents: number;
  isOnSale: boolean;
  saleState: "none" | "scheduled" | "active" | "expired";
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  saleLabel: string | null;
  lowest30dCents: number | null; // null tant qu'aucun historique réel n'est enregistré
}

export interface PublicPricingSnapshot {
  version: number;
  generatedAt: string;
  skus: Record<SkuId, ResolvedSkuPrice>;
}

export interface PromoReservation {
  capsuleId: string;
  sessionId?: string;
  customerEmail?: string;
  reservedAt: string; // ISO
  expiresAt: string;  // ISO (ex: +35 min, aligné sur l'expiration Stripe Checkout)
  status: "reserved" | "consumed" | "released";
  updatedAt: string;
}

export interface PromoCodeDoc {
  code: string; // normalisé en MAJUSCULES sans espaces
  kind: "public" | "single_use";
  discountType: "amount" | "percent"; // "amount" en centimes, "percent" en %
  value: number;
  appliesTo: Array<"porteClef" | "numerique">;
  applicableSkuIds?: Array<"porte_clef_qr" | "porte_clef_nfc">; // optionnel : restreindre un code porte-clé à une variante précise
  minAmountCents: number;
  startsAt: string; // ISO
  endsAt: string;   // ISO
  maxRedemptions: number | null; // 1 pour single_use, null ou N pour public
  redeemedCount: number; // uniquement les paiements confirmés (consumed)
  reservations?: Record<string, PromoReservation>; // clé = capsuleId
  active: boolean;
  syncToMerchantPromotions: boolean;
  longTitle?: string;
  createdAt: string;
  updatedAt: string;
  merchantPromotionId?: string;
  merchantStatus?: "not_synced" | "transmitted" | "processed" | "approved" | "live" | "disapproved" | "error";
  merchantStatusMessage?: string;
}

export const DEFAULT_SKUS: Record<SkuId, SkuPricingConfig> = {
  porte_clef_qr: {
    id: "porte_clef_qr",
    name: "Porte-clé personnalisé — QR code gravé",
    category: "porteClef",
    basePriceCents: 2490,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  porte_clef_nfc: {
    id: "porte_clef_nfc",
    name: "Porte-clé personnalisé — QR code + puce NFC",
    category: "porteClef",
    basePriceCents: 2790,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  numerique_7j: {
    id: "numerique_7j",
    name: "Vocapsule numérique — Conservation 7 jours",
    category: "numerique",
    basePriceCents: 999,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  numerique_1an: {
    id: "numerique_1an",
    name: "Vocapsule numérique — Conservation 1 an",
    category: "numerique",
    basePriceCents: 1099,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  numerique_2ans: {
    id: "numerique_2ans",
    name: "Vocapsule numérique — Conservation 2 ans",
    category: "numerique",
    basePriceCents: 1199,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  option_smart: {
    id: "option_smart",
    name: "Option Souvenirs intelligents",
    category: "option",
    basePriceCents: 300,
    scheduledSale: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
};

export function computeSalePriceCents(basePriceCents: number, sale: ScheduledSale | null | undefined): number {
  if (!sale || !sale.enabled || sale.value <= 0) return basePriceCents;
  if (sale.type === "amount") {
    return Math.max(100, Math.round(basePriceCents - sale.value));
  }
  if (sale.type === "percent") {
    const pct = Math.min(95, Math.max(0, sale.value));
    return Math.max(100, Math.round(basePriceCents * (1 - pct / 100)));
  }
  return basePriceCents;
}

export function resolveSkuPrice(
  sku: SkuPricingConfig,
  now = new Date(),
  lowest30dCents: number | null = null
): ResolvedSkuPrice {
  const sale = sku.scheduledSale;
  let saleState: ResolvedSkuPrice["saleState"] = "none";
  let effectivePriceCents = sku.basePriceCents;
  let isOnSale = false;

  if (sale && sale.enabled && sale.value > 0 && sale.startsAt && sale.endsAt) {
    const startMs = Date.parse(sale.startsAt);
    const endMs = Date.parse(sale.endsAt);
    const nowMs = now.getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      if (nowMs < startMs) {
        saleState = "scheduled";
      } else if (nowMs >= startMs && nowMs <= endMs) {
        const candidate = computeSalePriceCents(sku.basePriceCents, sale);
        if (candidate < sku.basePriceCents) {
          saleState = "active";
          effectivePriceCents = candidate;
          isOnSale = true;
        }
      } else {
        saleState = "expired";
      }
    }
  }

  return {
    id: sku.id,
    name: sku.name,
    category: sku.category,
    basePriceCents: sku.basePriceCents,
    effectivePriceCents,
    isOnSale,
    saleState,
    saleStartsAt: sale?.enabled ? sale.startsAt : null,
    saleEndsAt: sale?.enabled ? sale.endsAt : null,
    saleLabel: sale?.enabled ? sale.label ?? null : null,
    lowest30dCents,
  };
}

export function formatEurFromCents(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",") + " €";
}

export function formatSchemaPriceFromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Interprète une chaîne date/heure locale `YYYY-MM-DDTHH:mm` saisie par l'administrateur
 * dans le fuseau horaire `Europe/Paris` (gère automatiquement CET +01:00 et CEST +02:00 aux changements d'heure)
 * et renvoie son horodatage ISO 8601 UTC. Si la chaîne comporte déjà un fuseau (`Z` ou `±HH:MM`), elle est normalisée telle quelle.
 */
export function parseParisLocalToUtcIso(input: string): string {
  const s = String(input ?? "").trim();
  if (!s) return new Date().toISOString();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) {
    const ms = Date.parse(s);
    if (Number.isNaN(ms)) throw new Error(`Date invalide: ${s}`);
    return new Date(ms).toISOString();
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) {
    const ms = Date.parse(s);
    if (Number.isNaN(ms)) throw new Error(`Date invalide: ${s}`);
    return new Date(ms).toISOString();
  }
  const [, yStr, moStr, dStr, hStr, miStr, secStr] = m;
  const year = Number(yStr);
  const month = Number(moStr);
  const day = Number(dStr);
  const hour = Number(hStr);
  const minute = Number(miStr);
  const second = Number(secStr ?? "0");

  // Calcul itératif exact via Intl.DateTimeFormat sur Europe/Paris (fiable en hiver +01:00 comme en été +02:00)
  const targetUtcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  let utcMs = targetUtcGuess;
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
    const asParisUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    const diff = asParisUtc - targetUtcGuess;
    utcMs -= diff;
  }
  return new Date(utcMs).toISOString();
}

export function formatUtcIsoToParisLocalInput(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(valid).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function splitOrderLineAmounts(
  baseProductCents: number,
  smartOptionCents: number,
  discountCents: number
): { mainLineCents: number; smartLineCents: number; finalTotalCents: number } {
  const subtotal = Math.max(50, Math.round(baseProductCents) + Math.round(smartOptionCents));
  const cleanDiscount = Math.min(Math.max(0, Math.round(discountCents)), Math.max(0, subtotal - 50));
  const finalTotalCents = subtotal - cleanDiscount;

  if (smartOptionCents <= 0) {
    return {
      mainLineCents: finalTotalCents,
      smartLineCents: 0,
      finalTotalCents,
    };
  }

  const maxMainReduction = Math.max(0, Math.round(baseProductCents) - 50);
  const mainReduction = Math.min(cleanDiscount, maxMainReduction);
  const remainingReduction = cleanDiscount - mainReduction;
  const mainLineCents = Math.round(baseProductCents) - mainReduction;
  const smartLineCents = Math.max(0, Math.round(smartOptionCents) - remainingReduction);

  return {
    mainLineCents,
    smartLineCents,
    finalTotalCents: mainLineCents + smartLineCents,
  };
}

export function buildDefaultPublicPricingSnapshot(now = new Date()): PublicPricingSnapshot {
  const skus = {} as Record<SkuId, ResolvedSkuPrice>;
  (Object.keys(DEFAULT_SKUS) as SkuId[]).forEach((id) => {
    skus[id] = resolveSkuPrice(DEFAULT_SKUS[id], now, null);
  });
  return {
    version: 1,
    generatedAt: now.toISOString(),
    skus,
  };
}
