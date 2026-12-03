import { Resend } from "resend";
import QRCode from "qrcode";
import * as opentype from "opentype.js";
import * as fs from "fs";
import * as path from "path";

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ─── Email client porte-clé ──────────────────────────────────────────────────
export function buildKeychainEmail({ capsuleId, engraveName, format, shippingName, nfcEnabled = false, smartSearchEnabled = false, amountCents }: {
  capsuleId: string; engraveName: string; format: string; shippingName: string; nfcEnabled?: boolean; smartSearchEnabled?: boolean; amountCents?: number;
}): string {
  const safeEngrave = engraveName.trim() ? escapeHtml(engraveName.toUpperCase()) : "Sans prénom (QR code seul)";
  const safeShippingName = escapeHtml(shippingName);
  const safeCapsuleId = escapeHtml(capsuleId);
  const baseCents = nfcEnabled ? 2790 : 2490;
  const effectiveTotalCents =
    typeof amountCents === "number" && amountCents > 0
      ? amountCents
      : baseCents + (smartSearchEnabled ? 300 : 0);
  const totalEuros = (effectiveTotalCents / 100).toFixed(2).replace(".", ",") + " €";
  const keychainLinePrice = (Math.max(0, effectiveTotalCents - (smartSearchEnabled ? 300 : 0)) / 100).toFixed(2).replace(".", ",") + " €";
  const formatLabel: Record<string, string> = {
    "etiquette-rect":     "Rectangulaire · 50×30 mm",
    "etiquette-arrondie": "Arrondie · 50,8×31,8 mm",
    "carre":              "Carré · 40×40 mm",
  };
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Commande VOSEKKO</title></head>
<body style="margin:0;padding:0;background:#0d0a0f;font-family:Georgia,'Times New Roman',serif;color:#f0e8d8;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0d0a0f;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#141018;border-radius:20px;border:1px solid rgba(201,169,110,0.15);overflow:hidden;">
        <tr><td style="background:linear-gradient(135deg,rgba(201,169,110,0.12),rgba(201,169,110,0.05));padding:36px 40px 28px;border-bottom:1px solid rgba(201,169,110,0.12);text-align:center;">
          <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.3em;text-transform:uppercase;color:#c9a96e;">VOSEKKO</p>
          <h1 style="margin:0;font-size:22px;font-weight:300;color:#f0e8d8;line-height:1.4;">Votre porte-clé est en cours de fabrication</h1>
        </td></tr>
        <tr><td style="padding:36px 40px;">
          <p style="margin:0 0 20px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">Merci ${safeShippingName} pour votre commande. ✦</p>
          <p style="margin:0 0 24px;font-size:15px;color:rgba(240,232,216,0.85);line-height:1.75;">Votre porte-clé en bois gravé au laser est en cours de fabrication. Vous recevrez un second email dès l'expédition.</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="background:rgba(201,169,110,0.06);border:1px solid rgba(201,169,110,0.2);border-radius:14px;margin:0 0 28px;">
            <tr><td style="padding:22px 24px;">
              <p style="margin:0 0 14px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;">Récapitulatif commande</p>
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Prénom gravé</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">${safeEngrave}</td></tr>
                <tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Format</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">${escapeHtml(formatLabel[format] ?? format)}</td></tr>
                <tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Matière</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">Bois naturel · Gravure laser</td></tr>
                <tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Porte-clé</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">${nfcEnabled ? `QR code + puce NFC au dos · ${keychainLinePrice}` : `QR code gravé · ${keychainLinePrice}`}</td></tr>
                ${smartSearchEnabled ? `<tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Option IA</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">Recherche intelligente &amp; chapitres · 3,00 €</td></tr>` : ""}
                <tr><td style="font-size:13px;color:rgba(240,232,216,0.5);padding:4px 0;">Livraison</td><td style="font-size:13px;color:#f0e8d8;text-align:right;padding:4px 0;">5–7 jours ouvrés · Gratuite</td></tr>
                <tr><td style="font-size:14px;font-weight:bold;color:#f0e8d8;padding:10px 0 4px;border-top:1px solid rgba(201,169,110,0.2);">Total réglé</td><td style="font-size:16px;font-weight:bold;color:#c9a96e;text-align:right;padding:10px 0 4px;border-top:1px solid rgba(201,169,110,0.2);">${totalEuros}</td></tr>
              </table>
              <p style="margin:18px 0 4px;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:rgba(201,169,110,0.6);">Référence</p>
              <p style="margin:0;font-family:ui-monospace,monospace;font-size:12px;color:rgba(240,232,216,0.4);">${safeCapsuleId}</p>
            </td></tr>
          </table>
          <p style="margin:0;font-size:13px;color:rgba(240,232,216,0.5);line-height:1.75;font-style:italic;">Des questions ? Répondez à cet email ou écrivez-nous à <a href="mailto:vosekko@outlook.com" style="color:#c9a96e;">vosekko@outlook.com</a>.</p>
        </td></tr>
        <tr><td style="padding:20px 40px 28px;border-top:1px solid rgba(255,255,255,0.06);text-align:center;">
          <p style="margin:0;font-size:11px;color:rgba(240,232,216,0.25);">© VOSEKKO · <a href="https://www.vosekko.com" style="color:rgba(240,232,216,0.35);text-decoration:none;">www.vosekko.com</a> · <a href="https://www.vosekko.com/cgv" style="color:rgba(240,232,216,0.35);text-decoration:none;">CGV</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Email admin nouvelle commande ───────────────────────────────────────────
const FONT_LABELS: Record<string, string> = {
  "Georgia, serif":              "Classique (Georgia)",
  "'Cinzel', serif":             "Romain (Cinzel)",
  "'Dancing Script', cursive":   "Cursif (Dancing Script)",
  "'Bebas Neue', sans-serif":    "Bold (Bebas Neue)",
  "'Pacifico', cursive":         "Arrondi (Pacifico)",
};

export function buildAdminOrderEmail({ capsuleId, engraveName, format, qrUrl, shippingName, shippingAddress, customerPhone, customerEmail, amount, engravingFont, nfcEnabled = false }: {
  capsuleId: string; engraveName: string; format: string; qrUrl: string;
  shippingName: string; shippingAddress: string; customerPhone: string; customerEmail: string; amount: number;
  engravingFont?: string; nfcEnabled?: boolean;
}): string {
  const formatLabel: Record<string, string> = {
    "etiquette-rect":     "Rectangulaire (50×30 mm)",
    "etiquette-arrondie": "Arrondie (50,8×31,8 mm)",
    "carre":              "Carré (40×40 mm)",
  };
  const fontLabel = FONT_LABELS[engravingFont ?? ""] ?? (engravingFont || "Classique (Georgia)");
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"/><title>Nouvelle commande VOSEKKO</title></head>
<body style="margin:0;padding:0;background:#0a0a14;font-family:Georgia,serif;color:#f0e8d8;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
    <tr><td align="center">
      <table width="540" cellpadding="0" cellspacing="0" style="max-width:540px;background:#141018;border-radius:16px;border:2px solid #c9a96e;overflow:hidden;">
        <tr><td style="background:#c9a96e;padding:20px 32px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.3em;text-transform:uppercase;color:#0d0a0f;">VOSEKKO — ADMIN</p>
          <h1 style="margin:4px 0 0;font-size:20px;font-weight:700;color:#0d0a0f;">🔑 Nouvelle commande porte-clé</h1>
        </td></tr>
        <tr><td style="padding:28px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr><td colspan="2" style="font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;padding-bottom:10px;">GRAVURE</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;width:140px;">Prénom à graver</td><td style="font-size:16px;font-weight:bold;color:#f0e8d8;">${escapeHtml(engraveName.toUpperCase())}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Format</td><td style="font-size:14px;color:#f0e8d8;">${escapeHtml(formatLabel[format] ?? format)}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Police</td><td style="font-size:14px;color:#f0e8d8;font-weight:bold;">${escapeHtml(fontLabel)}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Accès</td><td style="font-size:14px;color:#f0e8d8;font-weight:bold;">${nfcEnabled ? "QR code + puce NFC autocollante au dos" : "QR code seul (sans NFC)"}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Montant</td><td style="font-size:14px;color:#c9a96e;font-weight:bold;">${(amount / 100).toFixed(2)} €</td></tr>
          </table>
          <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:20px 0;"/>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr><td colspan="2" style="font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;padding-bottom:10px;">LIVRAISON</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;width:140px;">Nom</td><td style="font-size:14px;color:#f0e8d8;">${escapeHtml(shippingName)}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;vertical-align:top;">Adresse</td><td style="font-size:14px;color:#f0e8d8;">${escapeHtml(shippingAddress)}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Téléphone</td><td style="font-size:14px;color:#f0e8d8;">${escapeHtml(customerPhone || "—")}</td></tr>
            <tr><td style="font-size:14px;color:rgba(240,232,216,0.55);padding:4px 0;">Email</td><td style="font-size:14px;color:#f0e8d8;">${escapeHtml(customerEmail)}</td></tr>
          </table>
          <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:20px 0;"/>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr><td colspan="2" style="font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#c9a96e;padding-bottom:10px;">TECHNIQUE</td></tr>
            <tr><td style="font-size:13px;color:rgba(240,232,216,0.55);padding:4px 0;width:140px;">Capsule ID</td><td style="font-family:monospace;font-size:13px;color:rgba(240,232,216,0.7);">${escapeHtml(capsuleId)}</td></tr>
            <tr><td style="font-size:13px;color:rgba(240,232,216,0.55);padding:4px 0;">URL QR${nfcEnabled ? " + NFC" : ""}</td><td style="font-size:13px;color:#c9a96e;">${escapeHtml(qrUrl)}</td></tr>
          </table>
          <p style="margin:24px 0 0;font-size:12px;color:rgba(240,232,216,0.4);font-style:italic;">Le fichier LightBurn SVG est en pièce jointe de cet email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Mapping police → fichier local ─────────────────────────────────────────
const FONT_FILES: Record<string, string> = {
  "Georgia, serif":              "Georgia-Regular.ttf",
  "'Cinzel', serif":             "Cinzel-Regular.woff",
  "'Dancing Script', cursive":   "DancingScript-Bold.woff",
  "'Bebas Neue', sans-serif":    "BebasNeue-Regular.ttf",
  "'Pacifico', cursive":         "Pacifico-Regular.ttf",
};

async function loadFont(engravingFont: string): Promise<opentype.Font | null> {
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const filename = FONT_FILES[engravingFont] ?? "Georgia-Regular.ttf";
  console.log(`[loadFont] police="${engravingFont}" → fichier="${filename}" cwd="${process.cwd()}"`);
  try {
    const buf = fs.readFileSync(path.join(fontsDir, filename));
    const ot = await import("opentype.js");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parseFn: (ab: ArrayBuffer) => opentype.Font = (ot as any).parse ?? (ot as any).default?.parse;
    if (typeof parseFn !== "function") throw new Error("opentype.parse introuvable dans le module");
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const font = parseFn(ab);
    console.log(`[loadFont] OK — ${font.numGlyphs} glyphes`);
    return font;
  } catch (err) {
    console.error(`[loadFont] ERREUR "${filename}":`, err);
    return null;
  }
}

// URL courte gravée dans le QR / écrite sur la puce NFC (42 octets → QR version 3, 29 modules)
export function shortQrUrl(capsuleId: string): string {
  return `https://vosekko.com/c/${capsuleId}`;
}

// ─── Génération SVG LightBurn ─────────────────────────────────────────────────
export async function generateLightBurnSVG(capsuleId: string, engraveName: string, format: string, qrUrl: string, engravingFont = "Georgia, serif"): Promise<string> {
  const dims: Record<string, { w: number; h: number; rx: number }> = {
    "etiquette-rect":     { w: 30,   h: 50,   rx: 3  },
    "etiquette-arrondie": { w: 31.8, h: 50.8, rx: 14 },
    "carre":              { w: 40,   h: 40,   rx: 4  },
  };
  const dim = dims[format] ?? dims["etiquette-rect"];

  // Accès direct à la matrice QR (synchrone) — évite tout parsing SVG intermédiaire
  const qr = QRCode.create(qrUrl, { errorCorrectionLevel: "M" });
  const moduleCount = qr.modules.size;

  // ── Mise en page adaptative ──
  // On réserve une bande de texte en bas, des marges (plus grandes si coins très
  // arrondis), puis on dimensionne le QR pour tenir dans l'espace restant.
  // Évite tout débordement du texte (ex. format carré 40×40) ou rognage des
  // coins du QR par la découpe (ex. format arrondi en pilule).
  const hasLabel = engraveName && engraveName.trim().length > 0;
  const fontSize     = Math.min(dim.w, dim.h) * 0.10;
  const sideMargin   = Math.max(dim.w * 0.10, dim.rx * 0.45);
  const topOffset    = Math.max(dim.h * 0.08, dim.rx * 0.5);
  const gap          = hasLabel ? Math.max(1.5, dim.h * 0.035) : 0;
  const textBandH    = hasLabel ? fontSize * 1.3 : 0;
  const bottomMargin = Math.max(2, dim.rx * 0.4);

  const availH = dim.h - topOffset - gap - textBandH - bottomMargin;
  const availW = dim.w - sideMargin * 2;
  const maxQrMm = format === "carre" ? 23 : Infinity;
  const qrSizeMm = Math.min(availW, availH, maxQrMm);
  const qrTop = format === "carre" ? Math.max(topOffset, (dim.h - qrSizeMm - gap - textBandH) / 2) : topOffset;
  const qrX = (dim.w - qrSizeMm) / 2;
  const qrY = hasLabel ? qrTop : (dim.h - qrSizeMm) / 2;
  const modSize = qrSizeMm / moduleCount;

  // Un seul <path> avec toutes les coordonnées directement en mm — aucun transform,
  // entièrement compatible LightBurn (pas de scale/translate imbriqué)
  let d = "";
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.modules.get(col, row)) {
        const mx = (qrX + col * modSize).toFixed(4);
        const my = (qrY + row * modSize).toFixed(4);
        const ms = modSize.toFixed(4);
        d += `M${mx},${my}h${ms}v${ms}h-${ms}z`;
      }
    }
  }

  // Position du texte : sous le QR, dans la bande réservée
  const extraGap  = (format === "etiquette-rect" || format === "etiquette-arrondie") ? 5 : 0;
  const baselineY = qrY + qrSizeMm + gap + fontSize + extraGap;

  // Convertir le texte en paths SVG via opentype.js (seulement si un prénom est demandé)
  let textBlock = "  <!-- Sans prénom gravé (QR code seul) -->";
  if (hasLabel) {
    const font = await loadFont(engravingFont);
    let textPathData = "";
    if (font) {
      const label = engraveName.trim().toUpperCase();
      const textWidth = font.getAdvanceWidth(label, fontSize);
      const startX = (dim.w - textWidth) / 2;
      const glyphPath = font.getPath(label, startX, baselineY, fontSize);
      textPathData = glyphPath.toSVG(4);
    }
    textBlock = textPathData
      ? `  <!-- Prénom gravé en paths (police : ${escapeHtml(engravingFont)}) -->\n  <g fill="#000000">\n  ${textPathData}\n  </g>`
      : `  <!-- Prénom gravé (fallback texte) -->\n  <text x="${(dim.w / 2).toFixed(3)}" y="${baselineY.toFixed(3)}" text-anchor="middle" font-family="${escapeHtml(engravingFont)}" font-size="${fontSize.toFixed(3)}" font-weight="bold" fill="#000000">${escapeHtml(engraveName.trim().toUpperCase())}</text>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- LightBurn SVG — VOSEKKO — ${escapeHtml(capsuleId)} -->
<!-- Format : ${escapeHtml(format)} | Prénom : ${escapeHtml(engraveName)} | Police : ${escapeHtml(engravingFont)} -->
<svg xmlns="http://www.w3.org/2000/svg"
     viewBox="0 0 ${dim.w} ${dim.h}"
     width="${dim.w}mm" height="${dim.h}mm">

  <!-- ROUGE = Contour (ligne de coupe ou repère) -->
  <rect x="0.3" y="0.3" width="${(dim.w - 0.6).toFixed(2)}" height="${(dim.h - 0.6).toFixed(2)}"
        rx="${dim.rx}" ry="${dim.rx}"
        fill="none" stroke="#FF0000" stroke-width="0.25"/>

  <!-- NOIR = Gravure laser — QR Code (coordonnées directes en mm, sans transform) -->
  <!-- URL : ${qrUrl} -->
  <path fill="#000000" d="${d}"/>

${textBlock}

</svg>`;
}

// ─── Notification Pushover (optionnelle) ─────────────────────────────────────
export async function sendPushover(title: string, message: string): Promise<void> {
  const token = process.env.PUSHOVER_APP_TOKEN;
  const user  = process.env.PUSHOVER_USER_KEY;
  if (!token || !user) return;
  try {
    await fetch("https://api.pushover.net/1/messages.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, user, title, message, priority: 1 }),
    });
  } catch (e) {
    console.error("[pushover]", e);
  }
}

// ─── Notification Push Telegram (automatique via env ou Firestore settings/admin_notifications) ─
export async function sendTelegramOrderAlert(message: string): Promise<boolean> {
  try {
    let botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
    let chatId = process.env.TELEGRAM_CHAT_ID ?? "";

    if (!botToken || !chatId) {
      const { getAdminFirestore } = await import("./firebaseAdmin");
      const snap = await getAdminFirestore().collection("settings").doc("admin_notifications").get();
      if (snap.exists) {
        const d = snap.data() ?? {};
        botToken = botToken || String(d.telegramBotToken ?? "");
        chatId = chatId || String(d.telegramChatId ?? "");
      }
    }

    if (!botToken || !chatId) return false;

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        disable_web_page_preview: true,
      }),
    });
    return res.ok;
  } catch (e) {
    console.error("[telegram]", e);
    return false;
  }
}

// ─── Envoi groupé emails + Pushover pour une commande porteClef ──────────────
export async function sendKeychainOrderEmails({
  capsuleId, engraveName, format, qrUrl,
  shippingName, shippingAddress, customerPhone, customerEmail,
  amount, engravingFont, nfcEnabled = false,
}: {
  capsuleId: string; engraveName: string; format: string; qrUrl: string;
  shippingName: string; shippingAddress: string; customerPhone: string;
  customerEmail: string; amount: number; engravingFont?: string; nfcEnabled?: boolean;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn("[order-emails] RESEND_API_KEY absent — emails non envoyés");
    return;
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const adminEmail = process.env.ADMIN_EMAIL ?? "vosekko@outlook.com";

  if (customerEmail) {
    try {
      const { data, error } = await resend.emails.send({
        from: "VOSEKKO <ekko@vosekko.com>",
        to: customerEmail,
        subject: "Votre porte-clé VOSEKKO est en cours de fabrication ✦",
        html: buildKeychainEmail({ capsuleId, engraveName, format, shippingName, nfcEnabled, smartSearchEnabled: amount >= (nfcEnabled ? 3090 : 2790), amountCents: amount }),
      });
      if (error) console.error("[order-emails] email client ERREUR:", JSON.stringify(error));
      else console.log("[order-emails] email client envoyé →", customerEmail, "id:", data?.id);
    } catch (e) {
      console.error("[order-emails] email client exception:", e);
    }
  } else {
    console.warn("[order-emails] pas de customerEmail — email client non envoyé");
  }

  try {
    const shortUrl = shortQrUrl(capsuleId);
    const svg = await generateLightBurnSVG(capsuleId, engraveName, format, shortUrl, engravingFont);
    const { data, error } = await resend.emails.send({
      from: "VOSEKKO <ekko@vosekko.com>",
      to: adminEmail,
      subject: `🔴 [À FABRIQUER] Porte-clé VOSEKKO — ${(engraveName || "Sans prénom").toUpperCase()}`,
      headers: {
        "X-Priority": "1 (Highest)",
        "X-MSMail-Priority": "High",
        "Importance": "High",
      },
      html: buildAdminOrderEmail({ capsuleId, engraveName, format, qrUrl: shortUrl, shippingName, shippingAddress, customerPhone, customerEmail, amount, engravingFont, nfcEnabled }),
      attachments: [{
        filename: `lightburn-${(engraveName || "qr").toLowerCase()}-${(FONT_LABELS[engravingFont ?? ""] ?? "classique").split(" ")[0].toLowerCase()}-${capsuleId.slice(0, 8)}.svg`,
        content: Buffer.from(svg),
      }],
    });
    if (error) console.error("[order-emails] email admin ERREUR:", JSON.stringify(error));
    else console.log("[order-emails] email admin envoyé →", adminEmail, "id:", data?.id);

    const fontName = FONT_LABELS[engravingFont ?? ""] ?? engravingFont ?? "Classique";
    const formatNames: Record<string, string> = {
      "etiquette-rect": "Rectangulaire · 50×30 mm",
      "etiquette-arrondie": "Arrondie · 50,8×31,8 mm",
      carre: "Carré · 40×40 mm",
    };
    const fmtName = formatNames[format] ?? format;
    const tgText = [
      "🔴🔑 NOUVEAU PORTE-CLÉ À FABRIQUER",
      "",
      `• Prénom gravé : ${engraveName ? engraveName : "Sans prénom (QR seul)"}`,
      `• Police : ${fontName}`,
      `• Format : ${fmtName}`,
      `• Option : ${nfcEnabled ? "⚡ QR + PUCE NFC AU DOS" : "QR code seul"}`,
      `• Montant : ${(amount / 100).toFixed(2).replace(".", ",")} €`,
      "",
      `📦 LIVRAISON :`,
      `${shippingName || "Client"}`,
      `${shippingAddress || "Adresse dans Stripe"}`,
      `📞 Tél : ${customerPhone || "Non renseigné"}`,
      `✉️ Email : ${customerEmail || "Non renseigné"}`,
      "",
      `🔗 Lien QR/NFC : ${shortUrl}`,
      `👉 Gérer dans Mon compte : https://www.vosekko.com/compte`,
    ].join("\n");

    sendTelegramOrderAlert(tgText).catch((e) => console.error("[order-emails] telegram:", e));

    sendPushover(
      "🔑 Nouvelle commande VOSEKKO",
      `Prénom : ${engraveName}\nFormat : ${format}\nNFC au dos : ${nfcEnabled ? "oui" : "non"}\nClient : ${shippingName}\n${shippingAddress}`
    ).catch((e) => console.error("[order-emails] pushover:", e));
  } catch (e) {
    console.error("[order-emails] email admin exception:", e);
  }
}
