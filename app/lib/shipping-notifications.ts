import { Resend } from "resend";
import { SITE_URL } from "./site";

const FROM = "VOSEKKO <ekko@vosekko.com>";
const REPLY_TO = "vosekko@outlook.com";

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function reviewUrl(token: string): string {
  return `${SITE_URL}/avis/nouveau/${token}`;
}

function layout(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#0d0a0f;font-family:Georgia,'Times New Roman',serif;color:#f0e8d8;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0d0a0f;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#141018;border-radius:20px;border:1px solid rgba(201,169,110,0.15);overflow:hidden;">
        <tr><td style="padding:32px 40px 24px;border-bottom:1px solid rgba(201,169,110,0.12);text-align:center;">
          <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.3em;text-transform:uppercase;color:#c9a96e;">VOSEKKO</p>
          <h1 style="margin:0;font-size:22px;font-weight:300;color:#f0e8d8;line-height:1.4;">${esc(title)}</h1>
        </td></tr>
        <tr><td style="padding:32px 40px;">${body}</td></tr>
        <tr><td style="padding:20px 40px 28px;border-top:1px solid rgba(255,255,255,0.06);text-align:center;">
          <p style="margin:0;font-size:11px;color:rgba(240,232,216,0.25);">© VOSEKKO · <a href="https://vosekko.com" style="color:rgba(240,232,216,0.35);text-decoration:none;">vosekko.com</a> · <a href="https://vosekko.com/cgv" style="color:rgba(240,232,216,0.35);text-decoration:none;">CGV</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const P = "margin:0 0 20px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;";

export function safeTrackingUrl(url: unknown): string {
  const u = String(url ?? "").trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(u) && u.length <= 500 ? u : "";
}

export function buildShippedEmail({ name, trackingNumber, trackingUrl }: { name: string; trackingNumber?: string; trackingUrl?: string }): string {
  const hello = name.trim() ? `Bonjour ${esc(name.trim())},` : "Bonjour,";
  const tracking = trackingNumber
    ? `<table width="100%" cellpadding="0" cellspacing="0" style="background:rgba(201,169,110,0.06);border:1px solid rgba(201,169,110,0.2);border-radius:14px;margin:0 0 24px;"><tr><td style="padding:18px 22px;">
        <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;">Numéro de suivi</p>
        <p style="margin:0;font-family:ui-monospace,monospace;font-size:15px;color:#f0e8d8;">${esc(trackingNumber)}</p>
        ${trackingUrl ? `<p style="margin:12px 0 0;"><a href="${esc(trackingUrl)}" style="color:#c9a96e;font-size:14px;">Suivre mon colis</a></p>` : ""}
      </td></tr></table>`
    : "";
  return layout(
    "Votre porte-clé est en route",
    `<p style="${P}">${hello}</p>
     <p style="${P}">Bonne nouvelle : votre porte-clé VOSEKKO a bien été expédié. ✦</p>
     ${tracking}
     <p style="${P}">Il devrait vous parvenir dans les 3 à 4 jours ouvrés (Suisse : un peu plus, avec le passage en douane). Dès qu'il est entre vos mains, scannez le QR code pour retrouver vos voix.</p>
     <p style="margin:0;font-size:13px;color:rgba(240,232,216,0.5);line-height:1.75;font-style:italic;">Une question ? Écrivez-nous à <a href="mailto:${REPLY_TO}" style="color:#c9a96e;">${REPLY_TO}</a>.</p>`
  );
}

export function buildReviewRequestEmail({ name, url }: { name: string; url: string }): string {
  const hello = name.trim() ? `Bonjour ${esc(name.trim())},` : "Bonjour,";
  return layout(
    "Votre avis nous intéresse",
    `<p style="${P}">${hello}</p>
     <p style="${P}">Votre porte-clé VOSEKKO devrait maintenant être entre vos mains. Nous espérons qu'il vous plaît !</p>
     <p style="${P}">Pourriez-vous nous dire ce que vous en pensez ? Votre retour, avec une photo si vous le souhaitez, aide d'autres familles à nous découvrir. Cela ne prend qu'une minute.</p>
     <p style="margin:28px 0;text-align:center;"><a href="${esc(url)}" style="display:inline-block;background:#c9a96e;color:#0d0a0f;text-decoration:none;font-size:14px;font-weight:bold;letter-spacing:0.08em;padding:14px 28px;border-radius:999px;">Donner mon avis</a></p>
     <p style="margin:0;font-size:12px;color:rgba(240,232,216,0.4);line-height:1.7;font-style:italic;">Votre avis sera relu avant d'être publié sur notre site. Ce lien est personnel et ne peut être utilisé qu'une seule fois.</p>`
  );
}

export async function sendCustomerMail(opts: { to: string; subject: string; html: string; idempotencyKey?: string }): Promise<{ ok: boolean; error?: string }> {
  if (!process.env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY absent" };
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send(
      { from: FROM, replyTo: REPLY_TO, to: opts.to, subject: opts.subject, html: opts.html },
      opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined
    );
    if (error) return { ok: false, error: JSON.stringify(error) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export type SendOnceKind = "shippedEmail" | "reviewRequest";
export type SendOnceResult = "sent" | "already_sent" | "in_progress" | "failed";

const LEASE_MS = 10 * 60 * 1000;

/**
 * Envoi exactement-une-fois d'un mail client :
 * 1. réservation atomique (transaction Firestore) : refus si déjà envoyé ou si une réservation de moins de 10 min existe ;
 * 2. envoi Resend avec une clé d'idempotence stable (dédoublonnage côté Resend pendant 24 h, même si l'écriture finale échoue) ;
 * 3. marquage « envoyé » ; en cas d'échec d'envoi, la réservation est libérée pour permettre une nouvelle tentative.
 */
export async function sendCustomerMailOnce(opts: {
  ref: FirebaseFirestore.DocumentReference;
  kind: SendOnceKind;
  to: string;
  subject: string;
  html: () => string;
  extraOnSent?: Record<string, unknown>;
}): Promise<{ result: SendOnceResult; error?: string }> {
  const { ref, kind } = opts;
  const sentField = `${kind}SentAt`;
  const reservedField = `${kind}ReservedAt`;
  const db = ref.firestore;

  const reserved = await db.runTransaction(async (tx) => {
    const x = (await tx.get(ref)).data() ?? {};
    if (x[sentField]) return "already_sent" as const;
    const at = typeof x[reservedField] === "string" ? Date.parse(x[reservedField]) : NaN;
    if (Number.isFinite(at) && Date.now() - at < LEASE_MS) return "in_progress" as const;
    tx.update(ref, { [reservedField]: new Date().toISOString() });
    return "reserved" as const;
  });
  if (reserved !== "reserved") return { result: reserved };

  const res = await sendCustomerMail({ to: opts.to, subject: opts.subject, html: opts.html(), idempotencyKey: `${kind}-${ref.id}` });
  if (res.ok) {
    await ref.update({ [sentField]: new Date().toISOString(), [reservedField]: null, ...(opts.extraOnSent ?? {}) });
    return { result: "sent" };
  }
  await ref.update({ [reservedField]: null }).catch(() => {});
  return { result: "failed", error: res.error };
}
