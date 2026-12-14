export const GA_CURRENCY = "EUR";

export interface GaItem {
  item_id: string;
  item_name: string;
  item_category: string;
  price: number;
  quantity: number;
  coupon?: string;
}

export function buildGaItems(o: {
  isPorteClef: boolean;
  withNfc?: boolean;
  storage?: number;
  withSmartSearch?: boolean;
  mainCents: number;
  smartCents?: number;
  coupon?: string;
}): GaItem[] {
  const coupon = o.coupon ? { coupon: o.coupon } : {};
  const main: GaItem = o.isPorteClef
    ? {
        item_id: o.withNfc ? "porte_clef_nfc" : "porte_clef_qr",
        item_name: "Porte-clé VOSEKKO en bois gravé",
        item_category: "Porte-clé",
        price: o.mainCents / 100,
        quantity: 1,
        ...coupon,
      }
    : {
        item_id: o.storage === 100 ? "numerique_1an" : o.storage === 200 ? "numerique_2ans" : "numerique_7j",
        item_name: "Vocapsule VOSEKKO — Accès complet",
        item_category: "Vocapsule numérique",
        price: o.mainCents / 100,
        quantity: 1,
        ...coupon,
      };
  const items = [main];
  if (o.withSmartSearch && (o.smartCents ?? 0) > 0) {
    items.push({
      item_id: "option_smart",
      item_name: "Option Souvenirs intelligents",
      item_category: "Option",
      price: (o.smartCents as number) / 100,
      quantity: 1,
    });
  }
  return items;
}

export interface GaCheckoutSummary {
  currency: string;
  value: number;
  coupon?: string;
  items: GaItem[];
}
