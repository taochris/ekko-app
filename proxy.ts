import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const pages = new Map([
  ["/", "accueil"], ["/produit", "produit"], ["/numerique", "numerique"],
  ["/blog", "blog"], ["/faq", "faq"], ["/inspirations", "inspirations"],
  ["/comment-ca-marche", "guide"], ["/contact", "contact"],
]);

export function proxy(req: NextRequest, event: NextFetchEvent) {
  const next = NextResponse.next();
  const h = req.headers;
  if (process.env.VERCEL_ENV !== "production" || req.nextUrl.hostname !== "www.vosekko.com" ||
      req.method !== "GET" || h.get("sec-fetch-dest") !== "document" ||
      h.get("sec-fetch-mode") !== "navigate" || h.has("rsc") ||
      h.has("next-router-prefetch") || h.has("purpose") || h.has("sec-purpose") ||
      req.cookies.get("vo-no-count")?.value === "1" || req.nextUrl.searchParams.has("ga_test") ||
      /bot|crawler|spider|preview|headless|slurp|facebookexternalhit/i.test(h.get("user-agent") || "")) return next;
  const key = pages.get(req.nextUrl.pathname);
  if (!key) return next;
  // Only a boolean leaves the request scope. No referrer or campaign data.
  const entry = ["cross-site", "none"].includes(h.get("sec-fetch-site") || "");
  event.waitUntil(import("./app/lib/audienceCounts").then(m => m.increment(key, entry))
    .catch(() => console.warn("[audience] écriture indisponible")));
  return next;
}

export const config = { matcher: ["/", "/produit", "/numerique", "/blog", "/faq", "/inspirations", "/comment-ca-marche", "/contact"] };
