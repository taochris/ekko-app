"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/react";
import {
  GA_MEASUREMENT_ID,
  getConsentSnapshot, vercelConsent,
  isTestMode,
  isTrackingAllowedHost,
  trackEvent,
} from "../lib/analytics";
import { sanitizeAnalyticsUrl } from "../lib/gaUrl";

const subscribeStorage = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

export default function AnalyticsWrapper() {
  const consent = useSyncExternalStore(subscribeStorage, getConsentSnapshot, () => null);
  const allowedHost = useSyncExternalStore(subscribeStorage, isTrackingAllowedHost, () => false);
  const testMode = useSyncExternalStore(subscribeStorage, isTestMode, () => false);
  const vercel = useSyncExternalStore(subscribeStorage, vercelConsent, () => false);
  const active = consent === "accepted" && allowedHost;
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);
  const lastLocation = useRef("");

  useEffect(() => {
    if (!active) return;
    if (lastPath.current === null) {
      lastPath.current = pathname;
      lastLocation.current = sanitizeAnalyticsUrl(window.location.href, window.location.hostname);
      return;
    }
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const location = sanitizeAnalyticsUrl(window.location.href, window.location.hostname);
    window.gtag?.("set", { page_location: location, page_referrer: lastLocation.current });
    trackEvent("page_view", { page_location: location, page_referrer: lastLocation.current });
    lastLocation.current = location;
  }, [active, pathname]);

  const audience = allowedHost && !testMode && vercel
    ? <Analytics beforeSend={(event) => ({ ...event, url: sanitizeAnalyticsUrl(event.url, window.location.hostname) })} /> : null;
  if (!active) return audience;

  const extra = testMode ? `, debug_mode: true, traffic_type: 'internal'` : "";

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          var sanitize = ${sanitizeAnalyticsUrl.toString()};
          var loc = sanitize(location.href, location.hostname);
          var ref = sanitize(document.referrer, location.hostname);
          gtag('js', new Date());
          gtag('set', { page_location: loc, page_referrer: ref });
          gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false${extra} });
          gtag('event', 'page_view', { page_location: loc, page_referrer: ref${extra} });
        `}
      </Script>
      {audience}
    </>
  );
}
