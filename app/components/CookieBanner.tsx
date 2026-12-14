"use client";
import { useEffect, useRef, useState } from "react";
import { CONSENT_KEY, GA_MEASUREMENT_ID, getConsentSnapshot } from "../lib/analytics";

const openEvent = "vosekko:preferences";
export function CookieSettings() {
  return <button type="button" onClick={() => window.dispatchEvent(new Event(openEvent))}
    style={{ color: "#d7bb88", fontSize: 14, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start" }}>
    Gérer mes cookies
  </button>;
}

function consentRecord(accept: boolean) {
  return JSON.stringify({ choice: accept ? "accepted" : "rejected", until: Date.now() + 180 * 86400000 });
}

function clearAudienceCookies() {
  const domain = location.hostname.split(".").slice(-2).join(".");
  for (const pair of document.cookie.split(";")) {
    const name = pair.trim().split("=")[0];
    if (name !== "_ga" && name !== "_ga_" + GA_MEASUREMENT_ID.slice(2)) continue;
    for (const suffix of ["", "; Domain=" + location.hostname, "; Domain=" + domain]) {
      document.cookie = name + "=; Max-Age=0; Path=/" + suffix;
    }
  }
}

export default function CookieBanner() {
  const [visible, show] = useState(false);
  const [error, setError] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = () => {
      show(true);
      requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    };
    const sync = () => {
      const current = getConsentSnapshot();
      show(!current);
      if (current !== "accepted") {
        Object.assign(window, { ["ga-disable-" + GA_MEASUREMENT_ID]: true });
        clearAudienceCookies();
        if (window.gtag) location.reload();
      }
    };
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === CONSENT_KEY) sync();
    };
    sync();
    window.addEventListener(openEvent, open);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(openEvent, open);
      window.removeEventListener("storage", storage);
    };
  }, []);

  function choose(accept: boolean) {
    const previous = getConsentSnapshot();
    try {
      localStorage.setItem(CONSENT_KEY, consentRecord(accept));
    } catch {
      setError(true);
      if (!accept) show(false);
      return;
    }
    if (!accept) {
      Object.assign(window, { ["ga-disable-" + GA_MEASUREMENT_ID]: true });
      clearAudienceCookies();
    }
    show(false);
    if (accept !== (previous === "accepted")) location.reload();
  }
  if (!visible) return null;
  return <div ref={panel} tabIndex={-1} role="region" aria-label="Préférences de mesure d’audience"
    style={{ position:"fixed", inset:"auto 0 0", zIndex:9999, background:"#151117", color:"#f0e8d8",
      padding:"18px 20px max(18px, env(safe-area-inset-bottom))", borderTop:"1px solid #675336",
      maxHeight:"80dvh", overflowY:"auto", boxShadow:"0 -8px 32px #0005" }}>
    <div style={{maxWidth:850, margin:"auto", font:"15px/1.5 Georgia, serif"}}>
      <strong style={{fontSize:18}}>Mesure d’audience et des ventes</strong>
      <p style={{margin:"8px 0"}}>Avec votre accord, VOSEKKO utilise Google Analytics et Vercel Analytics pour mesurer la fréquentation du site. Google Analytics relie aussi vos achats à vos visites pour évaluer nos campagnes. Vous pouvez commander sans accepter.</p>
      <p>Modifiez votre choix à tout moment via « Gérer mes cookies ».{" "}
        <a href="/rgpd#cookies" target="_blank" rel="noopener noreferrer" style={{color:"#e5c28a",textDecoration:"underline"}}>En savoir plus</a>
      </p>
      {error && <p role="alert">Stockage indisponible. La mesure reste désactivée.</p>}
      <div style={{display:"flex", gap:12, marginTop:14, flexWrap:"wrap"}}>
        {[false,true].map(value => <button key={String(value)} type="button" onClick={() => choose(value)}
          style={{padding:"10px 24px",minHeight:44,background:"#30271e",border:"1px solid #c9a96e",borderRadius:10,color:"#f5deb3",cursor:"pointer"}}>
          {value ? "Accepter" : "Refuser"}
        </button>)}
      </div>
    </div>
  </div>;
}
