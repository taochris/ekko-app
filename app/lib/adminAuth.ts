import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "./firebaseAdmin";

export const ADMIN_UIDS = new Set(["P2zXABb32JWGnOT0TZicWLL35lk2"]);
export const ADMIN_EMAILS = new Set(["taochris66@hotmail.fr", "vosekko@outlook.com"]);

/**
 * Vérifie que la requête provient d'un compte administrateur authentifié via son Firebase ID Token.
 * Ne fait jamais confiance à un simple `uid` envoyé dans le body JSON.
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
    const isAdmin = ADMIN_UIDS.has(decoded.uid) || (!!email && ADMIN_EMAILS.has(email));
    if (!isAdmin) return { ok: false };
    return { ok: true, uid: decoded.uid, email: email || decoded.uid };
  } catch {
    return { ok: false };
  }
}

/**
 * Vérifie l'en-tête `Authorization: Bearer <CRON_SECRET>` en temps constant (`crypto.timingSafeEqual`).
 * Exige que la variable d'environnement serveur `CRON_SECRET` soit définie et indépendante (au moins 16 caractères).
 * Ne dérive aucun secret à partir d'autres clés et n'expose jamais la valeur de `CRON_SECRET`.
 */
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

export function isCronSecretConfigured(): boolean {
  return (process.env.CRON_SECRET ?? "").trim().length >= 16;
}
