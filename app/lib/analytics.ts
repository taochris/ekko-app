import { GA_CURRENCY, GaCheckoutSummary, GaItem, buildGaItems } from "./ga4Items";
import { parseGaClientId, parseGaSessionId } from "./gaCookies";

export const GA_MEASUREMENT_ID = "G-HSCJ0SY2NK";
export const CONSENT_KEY = "ekko-cookie-consent-v2";
const TEST_KEY = "ekko-ga-test";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Mode test : `?ga_test=1` l'active (stocké localement), `?ga_test=0` le désactive.
 * Les événements sont alors marqués `debug_mode` (visibles dans GA4 DebugView) et `traffic_type=internal`
 * (exclus des rapports dès que le filtre de données « Trafic interne » est actif dans GA4).
 */
export function syncTestModeFromUrl(): void {
  try {
    const v = new URLSearchParams(window.location.search).get("ga_test");
    if (v === "1") localStorage.setItem(TEST_KEY, "1");
    else if (v === "0") localStorage.removeItem(TEST_KEY);
  } catch {
    /* ignore */
  }
}

export function isTestMode(): boolean {
  if (typeof window === "undefined") return false;
  syncTestModeFromUrl();
  try {
    return localStorage.getItem(TEST_KEY) === "1";
  } catch {
    return false;
  }
}

export function isProductionHost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "vosekko.com" || h.endsWith(".vosekko.com") || h === "vosekko.fr" || h.endsWith(".vosekko.fr");
}

export function isTrackingAllowedHost(): boolean {
  return isProductionHost() || isTestMode();
}

export function getConsentSnapshot(): string | null {
  try {
    const value = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    if (typeof value?.until !== "number" || value.until <= Date.now()) return null;
    return value.choice === "accepted" || value.choice === "rejected" ? value.choice : null;
  } catch {
    return null;
  }
}

export function vercelConsent(): boolean {
  const choice = getConsentSnapshot();
  if (!choice) return false;
  try {
    const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return saved?.vercel === true || (saved?.vercel === undefined && choice === "accepted");
  } catch { return false; }
}

export function hasAnalyticsConsent(): boolean {
  return typeof window !== "undefined" && getConsentSnapshot() === "accepted";
}

function canTrack(): boolean {
  return isTrackingAllowedHost() && hasAnalyticsConsent();
}

export function trackEvent(name: string, params: Record<string, unknown> = {}): void {
  if (!canTrack()) return;
  window.dataLayer = window.dataLayer || [];
  const gtag =
    window.gtag ??
    function () {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
  const test = isTestMode();
  if (test) console.info("[ga4:test]", name, params);
  gtag("event", name, test ? { ...params, debug_mode: true, traffic_type: "internal" } : params);
}

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[-.]/g, "\\$&")}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export function getGaIdentifiers(): { clientId?: string; sessionId?: string; test?: boolean } {
  if (!canTrack()) return {};
  const clientId = parseGaClientId(readCookie("_ga"));
  const sessionId = parseGaSessionId(readCookie(`_ga_${GA_MEASUREMENT_ID.replace("G-", "")}`));
  return {
    ...(clientId ? { clientId } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(isTestMode() ? { test: true } : {}),
  };
}

function onceThisSession(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    /* ignore */
  }
  return true;
}

export function trackViewItem(o: Parameters<typeof buildGaItems>[0]): void {
  const items = buildGaItems(o);
  if (!onceThisSession(`ga_view_item_${items[0].item_id}`)) return;
  trackEvent("view_item", { currency: GA_CURRENCY, value: o.mainCents / 100, items });
}

export function trackBeginCheckout(summary?: GaCheckoutSummary | null): void {
  if (!summary?.items?.length) return;
  trackEvent("begin_checkout", {
    currency: summary.currency,
    value: summary.value,
    ...(summary.coupon ? { coupon: summary.coupon } : {}),
    items: summary.items as GaItem[],
  });
}

/* Événements personnalisés : uniquement des compteurs et des catégories, jamais de contenu audio, de nom de fichier, de texte saisi ou de donnée personnelle. */

export function trackConfiguratorStarted(o: Parameters<typeof buildGaItems>[0]): void {
  const items = buildGaItems(o);
  trackEvent("configurator_started", { item_id: items[0].item_id, product_type: o.isPorteClef ? "porteClef" : "numerique" });
}

export function trackAudioImportStarted(fileCount: number, hasZip: boolean): void {
  trackEvent("audio_import_started", { file_count: fileCount, has_zip: hasZip });
}

export function trackAudioImportCompleted(fileCount: number): void {
  trackEvent("audio_import_completed", { file_count: fileCount });
}

export function trackAiSearchUsed(resultCount: number): void {
  trackEvent("ai_search_used", { result_count: resultCount });
}

export function trackNfcSelected(source: string): void {
  trackEvent("nfc_selected", { source });
}

export function trackVocapsuleCreated(capsuleId: string, o: { productType?: string; nfc?: boolean; smartSearch?: boolean }): void {
  try {
    const k = `ga_vocapsule_created_${capsuleId}`;
    if (localStorage.getItem(k)) return;
    localStorage.setItem(k, "1");
  } catch {
    /* ignore */
  }
  trackEvent("vocapsule_created", {
    product_type: o.productType ?? "numerique",
    nfc: o.nfc === true,
    smart_search: o.smartSearch === true,
  });
}
