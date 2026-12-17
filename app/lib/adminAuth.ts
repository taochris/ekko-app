import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "./firebaseAdmin";
import { SITE_URL } from "./site";

export const ADMIN_UIDS = new Set(["P2zXABb32JWGnOT0TZicWLL35lk2"]);
export const ADMIN_EMAILS = new Set(["taochris66@hotmail.fr", "vosekko@outlook.com"]);

/**
 * Retourne une origine serveur de confiance pour les URLs internes et redirections Stripe :
 * n'utilise JAMAIS les en-têtes `Origin` ou `Host` envoyés par le navigateur (prévention SSRF / Host Header Injection).
 */
export function getTrustedServerOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_BASE_URL ?? "").trim().replace(/\/$/, "");
  if (configured && /^https?:\/\/(localhost(:\d+)?|127\.0\.0\.1(:\d+)?|(www\.)?vosekko\.com)$/i.test(configured)) {
    return configured;
  }
  if (process.env.VERCEL_ENV === "production") {
    return SITE_URL;
  }
  if (process.env.PORT) {
    return `http://localhost:${process.env.PORT}`;
  }
  return "http://localhost:3000";
}

/**
 * Vérifie que la requête provient d'un compte administrateur authentifié via son Firebase ID Token :
 * - Autorise un UID administrateur explicite (`ADMIN_UIDS`) ou un custom claim Firebase `admin === true`
 * - Si l'autorisation repose sur l'adresse e-mail (`ADMIN_EMAILS`), exige impérativement `decoded.email_verified === true`.
 * Ne fait jamais confiance à un simple `uid` ou `email` envoyé dans le corps JSON.
 */
export async function verifyAdminRequest(
  req: NextRequest
): Promise<{ ok: boolean; uid?: string; email?: string }> {
  try {
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return { ok: false };
    const decoded = await getAuth(getAdminApp()).verifyIdToken(token);
    const email = decoded.email?.toLowerCase() ?? "";
    const hasVerifiedUid = ADMIN_UIDS.has(decoded.uid);
    const hasCustomAdminClaim = Boolean((decoded as Record<string, unknown>).admin === true);
    const hasVerifiedAdminEmail =
      Boolean(email) && ADMIN_EMAILS.has(email) && decoded.email_verified === true;

    if (!hasVerifiedUid && !hasCustomAdminClaim && !hasVerifiedAdminEmail) {
      return { ok: false };
    }
    return { ok: true, uid: decoded.uid, email: email || decoded.uid };
  } catch {
    return { ok: false };
  }
}

export function verifyCronSecretHeader(req: NextRequest): boolean {
  const configured = (process.env.CRON_SECRET ?? "").trim();
  if (configured.length < 16) return false;
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!bearer || bearer.length !== configured.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(bearer, "utf8"), Buffer.from(configured, "utf8"));
  } catch {
    return false;
  }
}

export function verifyAtelierSecretHeader(req: NextRequest): boolean {
  const configured = (process.env.ATELIER_SECRET ?? "").trim();
  if (configured.length < 24) return false;
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!bearer || bearer.length !== configured.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(bearer, "utf8"), Buffer.from(configured, "utf8"));
  } catch {
    return false;
  }
}

export function isCronSecretConfigured(): boolean {
  return (process.env.CRON_SECRET ?? "").trim().length >= 16;
}
