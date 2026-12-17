/**
 * Nettoie une URL avant son envoi à Google Analytics (page_location / page_referrer).
 * Fonction volontairement autonome (aucune dépendance externe) : elle est aussi injectée telle quelle dans le script de la balise Google.
 * - Pages du site : identifiants privés (dont les jetons d'avis `/avis/nouveau/<jeton>`) remplacés par `:id`, requête réduite aux paramètres de campagne et d'affichage publics, fragment supprimé.
 * - Sites externes (ex. checkout.stripe.com) : seule l'origine est conservée.
 */
export function sanitizeAnalyticsUrl(raw: string, own?: string): string {
  if (!raw) return "";
  try {
    const u = new URL(raw, "https://www.vosekko.com");
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const isOwn =
      /(^|\.)vosekko\.(com|fr)$/.test(u.hostname) || (typeof own === "string" && own !== "" && u.hostname === own);
    if (!isOwn) return u.origin + "/";
    const path = u.pathname
      .replace(/^\/(capsule|c|v|i|echo)\/[^/]+/, "/$1/:id")
      .replace(/^\/avis\/nouveau\/[^/]+/, "/avis/nouveau/:id")
      .replace(/cs_(live|test)_[A-Za-z0-9]+/g, ":id");
    const allowed = /^(utm_[a-z_]+|gclid|gbraid|wbraid|dclid|variant|format|payment|mode|theme|ga_test)$/;
    const keep = new URLSearchParams();
    u.searchParams.forEach((value, key) => {
      if (allowed.test(key) && !/cs_(live|test)_/.test(value)) keep.append(key, value);
    });
    const qs = keep.toString();
    return u.origin + path + (qs ? "?" + qs : "");
  } catch {
    return "";
  }
}
