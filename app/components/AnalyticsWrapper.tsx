"use client";
import { useSyncExternalStore } from "react";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/react";
import {
  GA_MEASUREMENT_ID,
  getConsentSnapshot,
  isTestMode,
  isTrackingAllowedHost,
} from "../lib/analytics";

const subscribeStorage = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

export default function AnalyticsWrapper() {
  const consent = useSyncExternalStore(subscribeStorage, getConsentSnapshot, () => null);
  const allowedHost = useSyncExternalStore(subscribeStorage, isTrackingAllowedHost, () => false);
  const testMode = useSyncExternalStore(subscribeStorage, isTestMode, () => false);

  if (consent !== "accepted" || !allowedHost) return null;

  const config = testMode ? `, { debug_mode: true, traffic_type: 'internal' }` : "";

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
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}'${config});
        `}
      </Script>
      {!testMode && <Analytics />}
    </>
  );
}
