import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "./firebaseAdmin";

export const ADMIN_UIDS = new Set(["P2zXABb32JWGnOT0TZicWLL35lk2"]);
export const ADMIN_EMAILS = new Set(["taochris66@hotmail.fr", "vosekko@outlook.com"]);

export function getExpectedCronSecret(): string {
  if (process.env.CRON_SECRET) return process.env.CRON_SECRET.trim();
  const seed = process.env.STRIPE_SECRET_KEY || "vosekko-cron";
  return crypto.createHmac("sha256", seed).update("vosekko-pricing-sync-v1").digest("hex");
}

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
