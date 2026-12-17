"use client";
import { useEffect, useRef, useState } from "react";
import { CONSENT_KEY, GA_MEASUREMENT_ID, getConsentSnapshot, vercelConsent } from "../lib/analytics";

const openEvent = "vosekko:preferences";
export function CookieSettings() {
  return <button type="button" onClick={() => window.dispatchEvent(new Event(openEvent))}
    style={{ color: "#d7bb88", fontSize: 14, textDecoration: "underline", cursor: "pointer", alignSelf: "flex-start" }}>
    Gérer mes cookies
  </button>;
}

function consentRecord(accept: boolean, vercel: boolean, count: boolean) {
  return JSON.stringify({ vercel, count, choice: accept ? "accepted" : "rejected", until: Date.now() + 180 * 86400000 });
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

function opposed() {
  return document.cookie.split(";").some(pair => pair.trim() === "vo-no-count=1");
}
function opposition(off: boolean, duration = 15552000) {
  document.cookie = "vo-no-count=1; Path=/; SameSite=Lax; Secure; Max-Age=" + (off ? duration : 0);
}
export default function CookieBanner() {
  const [visible, show] = useState(false);
  const [error, setError] = useState(false);
  const [detail, details] = useState(false);
  const [google, setGoogle] = useState(false);
  const [vercel, setVercel] = useState(false);
  const [count, setCount] = useState(true);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = () => {
      details(false);
      setError(false);
      show(true);
      requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    };
    const sync = () => {
      const current = getConsentSnapshot();
      show(!current);
      if (current === "rejected") {
        try {
          const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
          if (saved?.count === undefined && !opposed()) opposition(true, Math.ceil((saved.until - Date.now())/1000));
        } catch { /* stockage indisponible */ }
      }
      if (current !== "accepted") {
        Object.assign(window, { ["ga-disable-" + GA_MEASUREMENT_ID]: true });
        clearAudienceCookies();
        if (window.gtag) location.reload();
      }
    };
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === CONSENT_KEY) location.reload();
    };
    sync();
    window.addEventListener(openEvent, open);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(openEvent, open);
      window.removeEventListener("storage", storage);
    };
  }, []);

  function personalize() {
    setGoogle(getConsentSnapshot() === "accepted");
    setVercel(vercelConsent());
    setCount(!opposed());
    details(true);
  }
  function choose(accept: boolean, va: boolean, aggregate: boolean) {
    const reload = accept !== (getConsentSnapshot() === "accepted") || va !== vercelConsent();
    let failed = false;
    try { opposition(!aggregate); failed = opposed() === aggregate; } catch { failed = true; }
    try {
      localStorage.setItem(CONSENT_KEY, consentRecord(accept, va, aggregate));
    } catch {
      setError(true);
      return;
    }
    if (!accept) {
      Object.assign(window, { ["ga-disable-" + GA_MEASUREMENT_ID]: true });
      clearAudienceCookies();
    }
    if (failed) {
      setError(true);
      if (reload) location.reload();
      return;
    }
    show(false);
    if (reload) location.reload();
  }
  if (!visible) return null;
  return <div ref={panel} tabIndex={-1} role="region" aria-label="Préférences de mesure d’audience"
    style={{ position:"fixed", inset:"auto 0 0", zIndex:9999, background:"#151117", color:"#f0e8d8",
      padding:"18px 20px max(18px, env(safe-area-inset-bottom))", borderTop:"1px solid #675336",
      maxHeight:"80dvh", overflowY:"auto", boxShadow:"0 -8px 32px #0005" }}>
    <div style={{maxWidth:850, margin:"auto", font:"15px/1.5 Georgia, serif"}}>
      <strong style={{fontSize:18}}>Vos préférences de confidentialité</strong>
      <p>Avec votre accord, Google Analytics relie vos visites à vos achats pour évaluer nos campagnes et Vercel Analytics mesure les pages vues. Vous pouvez commander sans accepter.</p>
      <p>Par défaut, notre serveur compte aussi les chargements de certaines pages publiques, sans identifiant. « Tout refuser » arrête les prochains comptages sur ce navigateur.</p>
      {detail && <fieldset style={{display:"grid",gap:12,padding:14,marginBlock:12}}>
        <legend>Personnaliser mes choix</legend>
        <span>Fonctionnement du site et mémorisation des préférences · nécessaires</span>
        <label><input type="checkbox" checked={count} onChange={e=>setCount(e.target.checked)} /> Compteurs globaux du serveur, sans suivi individuel</label>
        <label><input type="checkbox" checked={vercel} onChange={e=>setVercel(e.target.checked)} /> Vercel Analytics · fréquentation</label>
        <label><input type="checkbox" checked={google} onChange={e=>setGoogle(e.target.checked)} /> Google Analytics · visites, ventes et campagnes</label>
      </fieldset>}
      <p>Choix modifiable dans « Gérer mes cookies ».{" "}
        <a href="/rgpd#cookies" target="_blank" rel="noopener noreferrer" style={{color:"#e5c28a",textDecoration:"underline"}}>En savoir plus</a>
      </p>
      {error && <p role="alert">Impossible de mémoriser tous vos choix. Vérifiez le stockage du navigateur.</p>}
      <div style={{display:"flex", gap:10, marginTop:14, flexWrap:"wrap"}}>
        {[
          {title:"Tout refuser", run:()=>choose(false,false,false)},
          {title:detail ? "Enregistrer mes choix" : "Personnaliser", run:detail ? ()=>choose(google,vercel,count) : personalize},
          {title:"Tout accepter", run:()=>choose(true,true,true)}
        ].map(b=><button type="button" key={b.title} onClick={b.run}
          style={{padding:"10px 18px",minHeight:44,background:"#30271e",border:"1px solid #c9a96e",borderRadius:10,color:"#f5deb3",cursor:"pointer"}}>{b.title}</button>)}
      </div>
    </div>
  </div>;
}
