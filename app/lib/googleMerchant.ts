import crypto from "node:crypto";
import { SITE_URL } from "./site";
import {
  computeSalePriceCents,
  PromoCodeDoc,
  SkuPricingConfig,
} from "./pricingTypes";

export interface MerchantCredentialsConfig {
  accountId: string;
  productDataSourceId: string;
  promotionDataSourceId?: string;
  developerEmail?: string;
  gcpRegisteredAt?: string | null;
  gcpRegisteredProjectId?: string | null;
}

export type MerchantItemLifecycleState =
  | "not_configured"
  | "transmitted"
  | "processed"
  | "approved"
  | "live"
  | "disapproved"
  | "error";

export interface MerchantProductSyncDetail {
  skuId: "porte_clef_qr" | "porte_clef_nfc";
  offerId: string;
  productName: string;
  lifecycleState: MerchantItemLifecycleState;
  httpStatus: number;
  priceSentCents: number;
  salePriceSentCents: number | null;
  saleEffectivePeriod: { startTime: string; endTime: string } | null;
  reportingContexts?: Array<{ context: string; state: string }>;
  itemIssues?: Array<{ code: string; severity: string; description: string }>;
  errorMessage?: string;
  syncedAt: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const MERCHANT_SCOPE = "https://www.googleapis.com/auth/content";
const MERCHANT_BASE = "https://merchantapi.googleapis.com";

let cachedToken: { accessToken: string; expiresAtMs: number; email: string } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Résout la configuration Google Merchant API v1.
 * SÉCURITÉ : la clé privée (`GOOGLE_MERCHANT_PRIVATE_KEY`) et l'email du compte de service (`GOOGLE_MERCHANT_CLIENT_EMAIL`)
 * sont lus EXCLUSIVEMENT depuis les variables d'environnement serveur de Vercel.
 * Aucun secret n'est stocké dans Firestore et aucun repli sur la clé privée Firebase (`FIREBASE_ADMIN_PRIVATE_KEY`) n'est effectué.
 */
export function resolveMerchantServiceAccount(stored?: Partial<MerchantCredentialsConfig>) {
  const clientEmail = (process.env.GOOGLE_MERCHANT_CLIENT_EMAIL ?? "").trim();
  const rawKey = process.env.GOOGLE_MERCHANT_PRIVATE_KEY ?? "";
  const privateKey = rawKey.replace(/\\n/g, "\n").replace(/^"|"$/g, "").trim();

  const accountId = (
    process.env.GOOGLE_MERCHANT_ACCOUNT_ID ||
    stored?.accountId ||
    "5923535698"
  ).trim();
  const productDataSourceId = (
    process.env.GOOGLE_MERCHANT_DATA_SOURCE_ID ||
    stored?.productDataSourceId ||
    "10801957823"
  ).trim();
  const promotionDataSourceId = (
    process.env.GOOGLE_MERCHANT_PROMOTION_DATA_SOURCE_ID ||
    stored?.promotionDataSourceId ||
    ""
  ).trim();
  const developerEmail = (
    process.env.GOOGLE_MERCHANT_DEVELOPER_EMAIL ||
    stored?.developerEmail ||
    "vosekko@outlook.com"
  ).trim();

  return {
    accountId,
    productDataSourceId,
    promotionDataSourceId,
    developerEmail,
    clientEmail,
    privateKey,
    configured: Boolean(accountId && productDataSourceId && clientEmail && privateKey),
  };
}

export async function getMerchantAccessToken(stored?: Partial<MerchantCredentialsConfig>): Promise<string> {
  const creds = resolveMerchantServiceAccount(stored);
  if (!creds.clientEmail || !creds.privateKey) {
    throw new Error(
      "Variables serveur GOOGLE_MERCHANT_CLIENT_EMAIL et GOOGLE_MERCHANT_PRIVATE_KEY non configurées."
    );
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedToken &&
    cachedToken.email === creds.clientEmail &&
    cachedToken.expiresAtMs > Date.now() + 60_000
  ) {
    return cachedToken.accessToken;
  }

  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: creds.clientEmail,
    scope: MERCHANT_SCOPE,
    aud: TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  };
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.privateKey));
  const assertion = `${unsigned}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(
      `OAuth2 Google Merchant refusé (HTTP ${res.status}): ${data.error_description || data.error || "erreur inconnue"}`
    );
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + (data.expires_in ?? 3500) * 1000,
    email: creds.clientEmail,
  };
  return data.access_token;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<{ status: number; ok: boolean; json: Record<string, unknown>; rawText: string }> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, init);
      const rawText = await res.text().catch(() => "");
      let json: Record<string, unknown> = {};
      try {
        json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        json = {};
      }
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return { status: res.status, ok: res.ok, json, rawText };
      }
      lastError = new Error(`HTTP ${res.status}: ${rawText.slice(0, 240)}`);
    } catch (err) {
      lastError = err as Error;
    }
    if (attempt < maxAttempts) {
      const backoffMs = 800 * Math.pow(2, attempt - 1);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastError ?? new Error("Échec réseau Merchant API");
}

/**
 * Mécanisme officiel d'enregistrement du projet GCP auprès d'un compte Merchant Center (Merchant API v1) :
 * POST https://merchantapi.googleapis.com/accounts/v1/accounts/{account}/developerRegistration:registerGcp
 */
export async function registerGcpProjectWithMerchant(
  stored?: Partial<MerchantCredentialsConfig>
): Promise<{ ok: boolean; status: number; response: Record<string, unknown>; error?: string }> {
  const creds = resolveMerchantServiceAccount(stored);
  if (!creds.accountId) {
    return { ok: false, status: 400, response: {}, error: "GOOGLE_MERCHANT_ACCOUNT_ID manquant." };
  }
  try {
    const token = await getMerchantAccessToken(stored);
    const url = `${MERCHANT_BASE}/accounts/v1/accounts/${encodeURIComponent(creds.accountId)}/developerRegistration:registerGcp`;
    const { status, ok, json, rawText } = await fetchWithRetry(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ developerEmail: creds.developerEmail }),
    });
    return {
      ok,
      status,
      response: json,
      ...(ok ? {} : { error: `HTTP ${status}: ${rawText.slice(0, 280)}` }),
    };
  } catch (err) {
    return { ok: false, status: 0, response: {}, error: (err as Error).message };
  }
}

/**
 * Construit le corps `ProductInput` strictement conforme à Google Merchant API v1 (`products_v1`) :
 * - Aucun champ `channel` de niveau racine (supprimé en v1)
 * - `productAttributes` (et non `attributes` qui appartenait à v1beta)
 * - Identifiant produit v1 : `fr~FR~{offerId}`
 * - 4 pays cibles du catalogue (« VOSEKKO - Catalogue API ») : FR, BE, LU, CH
 * - Diffusion sur les fiches gratuites uniquement (`includedDestinations: ["FREE_LISTINGS"]`)
 */
export function buildProductInputPayload(sku: SkuPricingConfig) {
  const isNfc = sku.id === "porte_clef_nfc";
  const variantParam = isNfc ? "nfc" : "qr";
  const offerId = isNfc ? "vosekko-porte-cle-qr-nfc" : "vosekko-porte-cle-qr";
  const title = isNfc
    ? "Porte-clé audio personnalisé en bois avec QR code et puce NFC — VOSEKKO"
    : "Porte-clé audio personnalisé en bois avec QR code gravé — VOSEKKO";
  const description = isNfc
    ? "Porte-clé personnalisé en bois gravé au laser avec votre prénom, un QR code unique et une puce NFC au dos permettant d'écouter les messages vocaux de vos proches en approchant un téléphone compatible. 20 ans d'accès en ligne inclus."
    : "Porte-clé personnalisé en bois gravé au laser avec votre prénom et un QR code unique permettant de réunir et réécouter les messages vocaux de vos proches sur smartphone. 20 ans d'accès en ligne inclus.";

  const baseAmountMicros = String(Math.round(sku.basePriceCents) * 10_000);
  const sale = sku.scheduledSale;
  let salePriceAttr: Record<string, unknown> = {};
  let salePriceSentCents: number | null = null;
  let saleEffectivePeriod: { startTime: string; endTime: string } | null = null;

  if (sale && sale.enabled && sale.value > 0 && sale.startsAt && sale.endsAt) {
    const startMs = Date.parse(sale.startsAt);
    const endMs = Date.parse(sale.endsAt);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs && endMs > Date.now()) {
      const candidateCents = computeSalePriceCents(sku.basePriceCents, sale);
      if (candidateCents < sku.basePriceCents) {
        salePriceSentCents = candidateCents;
        saleEffectivePeriod = {
          startTime: new Date(startMs).toISOString(),
          endTime: new Date(endMs).toISOString(),
        };
        salePriceAttr = {
          salePrice: {
            amountMicros: String(Math.round(candidateCents) * 10_000),
            currencyCode: "EUR",
          },
          salePriceEffectiveDate: saleEffectivePeriod,
        };
      }
    }
  }

  const merchantShippingCountries = ["FR", "BE", "LU", "CH"];

  return {
    offerId,
    productKey: `fr~FR~${offerId}`,
    salePriceSentCents,
    saleEffectivePeriod,
    body: {
      offerId,
      contentLanguage: "fr",
      feedLabel: "FR",
      productAttributes: {
        title,
        description,
        link: `${SITE_URL}/produit?variant=${variantParam}`,
        imageLink: `${SITE_URL}/images/produit/formats_differents.png`,
        availability: "IN_STOCK",
        condition: "NEW",
        brand: "VOSEKKO",
        identifierExists: false,
        itemGroupId: "vosekko-porte-cle-bois",
        material: "Bois",
        includedDestinations: ["FREE_LISTINGS"],
        excludedDestinations: ["SHOPPING_ADS", "DISPLAY_ADS"],
        price: {
          amountMicros: baseAmountMicros,
          currencyCode: "EUR",
        },
        ...salePriceAttr,
        shipping: merchantShippingCountries.map((country) => ({
          country,
          price: { amountMicros: "0", currencyCode: "EUR" },
          minHandlingTime: "2",
          maxHandlingTime: "3",
          minTransitTime: "3",
          maxTransitTime: "4",
        })),
      },
    },
  };
}

/**
 * Interroge la ressource traitée `accounts/{account}/products/fr~FR~{offerId}` dans Merchant API v1.
 * - Seul un HTTP 404 (le produit vient d'être envoyé dans `productInputs` et Google ne l'a pas encore compilé dans `products`)
 *   correspond à l'état `"transmitted"`.
 * - Toute erreur d'authentification/autorisation ou serveur (HTTP 401, 403, 500, etc.) renvoie explicitement `"error"`.
 * - Distingue `"approved"` (aucun pays refusé ni en attente, mais diffusion `FREE_LISTINGS` non active ou partielle)
 *   de `"live"` (diffusé et approuvé sur `FREE_LISTINGS` pour l'ensemble des 4 pays cibles `FR`, `BE`, `LU`, `CH`).
 */
export async function inspectMerchantProductStatus(
  offerId: string,
  stored?: Partial<MerchantCredentialsConfig>
): Promise<{
  lifecycleState: MerchantItemLifecycleState;
  httpStatus: number;
  reportingContexts: Array<{ context: string; state: string }>;
  itemIssues: Array<{ code: string; severity: string; description: string }>;
  errorMessage?: string;
}> {
  const creds = resolveMerchantServiceAccount(stored);
  if (!creds.configured) {
    return { lifecycleState: "not_configured", httpStatus: 0, reportingContexts: [], itemIssues: [] };
  }
  try {
    const token = await getMerchantAccessToken(stored);
    const productKey = `fr~FR~${offerId}`;
    const url = `${MERCHANT_BASE}/products/v1/accounts/${encodeURIComponent(creds.accountId)}/products/${encodeURIComponent(productKey)}`;
    const { status, ok, json, rawText } = await fetchWithRetry(
      url,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      },
      2
    );

    if (status === 404) {
      return {
        lifecycleState: "transmitted",
        httpStatus: 404,
        reportingContexts: [],
        itemIssues: [],
      };
    }

    if (!ok) {
      return {
        lifecycleState: "error",
        httpStatus: status,
        reportingContexts: [],
        itemIssues: [],
        errorMessage: `Erreur lecture produit Merchant (HTTP ${status}): ${rawText.slice(0, 220)}`,
      };
    }

    const productStatus = (json.productStatus ?? {}) as Record<string, unknown>;
    const destStatuses = Array.isArray(productStatus.destinationStatuses)
      ? (productStatus.destinationStatuses as Array<Record<string, unknown>>)
      : [];
    const rawIssues = Array.isArray(productStatus.itemLevelIssues)
      ? (productStatus.itemLevelIssues as Array<Record<string, unknown>>)
      : [];

    const reportingContexts: Array<{ context: string; state: string }> = [];
    let hasApproved = false;
    let hasDisapproved = false;
    let hasPending = false;
    const freeListingApprovedCountries = new Set<string>();

    for (const d of destStatuses) {
      const ctx = String(d.reportingContext ?? "FREE_LISTINGS");
      const approved = Array.isArray(d.approvedCountries) ? d.approvedCountries.map(String) : [];
      const pending = Array.isArray(d.pendingCountries) ? d.pendingCountries.map(String) : [];
      const disapproved = Array.isArray(d.disapprovedCountries) ? d.disapprovedCountries.map(String) : [];

      if (ctx === "FREE_LISTINGS") {
        approved.forEach((c) => freeListingApprovedCountries.add(c));
      }

      if (disapproved.length > 0) {
        hasDisapproved = true;
        reportingContexts.push({ context: ctx, state: `disapproved (${disapproved.join(",")})` });
      } else if (approved.length > 0 && pending.length > 0) {
        hasApproved = true;
        hasPending = true;
        reportingContexts.push({
          context: ctx,
          state: `approved (${approved.join(",")}) / pending (${pending.join(",")})`,
        });
      } else if (approved.length > 0) {
        hasApproved = true;
        reportingContexts.push({ context: ctx, state: `approved (${approved.join(",")})` });
      } else if (pending.length > 0) {
        hasPending = true;
        reportingContexts.push({ context: ctx, state: `pending (${pending.join(",")})` });
      }
    }

    const itemIssues = rawIssues.map((iss) => ({
      code: String(iss.code ?? ""),
      severity: String(iss.severity ?? ""),
      description: String(iss.description ?? iss.detail ?? ""),
    }));

    const targetCountries = ["FR", "BE", "LU", "CH"];
    const allTargetsLiveOnFreeListings =
      targetCountries.every((c) => freeListingApprovedCountries.has(c)) && !hasPending;

    let lifecycleState: MerchantItemLifecycleState = "processed";
    if (hasDisapproved) {
      lifecycleState = "disapproved";
    } else if (allTargetsLiveOnFreeListings) {
      lifecycleState = "live";
    } else if (hasApproved) {
      lifecycleState = "approved";
    } else if (hasPending) {
      lifecycleState = "processed";
    }

    return {
      lifecycleState,
      httpStatus: status,
      reportingContexts,
      itemIssues,
    };
  } catch (err) {
    return {
      lifecycleState: "error",
      httpStatus: 0,
      reportingContexts: [],
      itemIssues: [],
      errorMessage: (err as Error).message,
    };
  }
}

export async function syncProductSkuToMerchant(
  sku: SkuPricingConfig,
  stored?: Partial<MerchantCredentialsConfig>
): Promise<MerchantProductSyncDetail> {
  const skuId = sku.id as "porte_clef_qr" | "porte_clef_nfc";
  const built = buildProductInputPayload(sku);
  const nowIso = new Date().toISOString();
  const creds = resolveMerchantServiceAccount(stored);

  if (!creds.configured) {
    return {
      skuId,
      offerId: built.offerId,
      productName: `accounts/${creds.accountId}/products/${built.productKey}`,
      lifecycleState: "not_configured",
      httpStatus: 0,
      priceSentCents: sku.basePriceCents,
      salePriceSentCents: built.salePriceSentCents,
      saleEffectivePeriod: built.saleEffectivePeriod,
      errorMessage:
        "Clé de compte de service Google Merchant (GOOGLE_MERCHANT_CLIENT_EMAIL / GOOGLE_MERCHANT_PRIVATE_KEY) en attente dans les variables d'environnement serveur.",
      syncedAt: nowIso,
    };
  }

  try {
    const token = await getMerchantAccessToken(stored);
    const dataSourceParam = creds.productDataSourceId.startsWith("accounts/")
      ? creds.productDataSourceId
      : `accounts/${creds.accountId}/dataSources/${creds.productDataSourceId}`;
    const url = `${MERCHANT_BASE}/products/v1/accounts/${encodeURIComponent(
      creds.accountId
    )}/productInputs:insert?dataSource=${encodeURIComponent(dataSourceParam)}`;

    const { status, ok, json, rawText } = await fetchWithRetry(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(built.body),
    });

    if (!ok) {
      return {
        skuId,
        offerId: built.offerId,
        productName: String(json.name ?? `accounts/${creds.accountId}/productInputs/${built.productKey}`),
        lifecycleState: "error",
        httpStatus: status,
        priceSentCents: sku.basePriceCents,
        salePriceSentCents: built.salePriceSentCents,
        saleEffectivePeriod: built.saleEffectivePeriod,
        errorMessage: `HTTP ${status}: ${rawText.slice(0, 260)}`,
        syncedAt: nowIso,
      };
    }

    const inspected = await inspectMerchantProductStatus(built.offerId, stored);
    // Si `productInputs:insert` a réussi (200 OK) mais que l'inspection immédiate renvoie 404, l'état est `"transmitted"`.
    // Si l'inspection renvoie une erreur d'API (401/403/500), on conserve `"error"` et son message.
    const finalLifecycle = inspected.lifecycleState;

    return {
      skuId,
      offerId: built.offerId,
      productName: String(
        json.product ?? json.name ?? `accounts/${creds.accountId}/products/${built.productKey}`
      ),
      lifecycleState: finalLifecycle,
      httpStatus: status,
      priceSentCents: sku.basePriceCents,
      salePriceSentCents: built.salePriceSentCents,
      saleEffectivePeriod: built.saleEffectivePeriod,
      reportingContexts: inspected.reportingContexts,
      itemIssues: inspected.itemIssues,
      ...(inspected.errorMessage ? { errorMessage: inspected.errorMessage } : {}),
      syncedAt: nowIso,
    };
  } catch (err) {
    return {
      skuId,
      offerId: built.offerId,
      productName: `accounts/${creds.accountId}/products/${built.productKey}`,
      lifecycleState: "error",
      httpStatus: 0,
      priceSentCents: sku.basePriceCents,
      salePriceSentCents: built.salePriceSentCents,
      saleEffectivePeriod: built.saleEffectivePeriod,
      errorMessage: (err as Error).message,
      syncedAt: nowIso,
    };
  }
}

/**
 * Synchronise un code promotionnel PUBLIC avec Google Merchant Promotions API v1 :
 * POST https://merchantapi.googleapis.com/promotions/v1/accounts/{account}/promotions:insert
 * - Inclut tous les champs requis par Promotions API v1 (`promotionDestinations: ["FREE_LISTINGS"]`, `promotionUrl`, `longTitle`, `couponValueType`, `offerType`, `productApplicability`, `promotionEffectiveTimePeriod`).
 * - Si la promotion est désactivée (`promo.active === false`), répercute immédiatement la désactivation auprès de Google en clôturant `promotionEffectiveTimePeriod.endTime` à l'instant courant.
 */
export async function syncPublicPromoToMerchant(
  promo: PromoCodeDoc,
  stored?: Partial<MerchantCredentialsConfig>
): Promise<{
  status: PromoCodeDoc["merchantStatus"];
  httpStatus: number;
  message?: string;
  promotionId: string;
}> {
  const promotionId = `vosekko_${promo.code.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`;
  if (promo.kind !== "public" || !promo.syncToMerchantPromotions) {
    return { status: "not_synced", httpStatus: 0, promotionId, message: "Non destiné à Merchant Promotions." };
  }
  // Le catalogue Google Merchant Center contient uniquement les porte-clés physiques :
  // un code réservé exclusivement à la vocapsule numérique ne s'applique à aucun produit du catalogue Merchant.
  if (!promo.appliesTo.includes("porteClef")) {
    return {
      status: "not_synced",
      httpStatus: 0,
      promotionId,
      message: "Ce code ne s'applique qu'à la vocapsule numérique (hors catalogue physique Google Merchant).",
    };
  }

  const creds = resolveMerchantServiceAccount(stored);
  if (!creds.accountId || !creds.promotionDataSourceId || !creds.clientEmail || !creds.privateKey) {
    return {
      status: "not_synced",
      httpStatus: 0,
      promotionId,
      message: "GOOGLE_MERCHANT_PROMOTION_DATA_SOURCE_ID ou clé serveur Merchant non configuré.",
    };
  }

  try {
    const token = await getMerchantAccessToken(stored);
    const dataSource = creds.promotionDataSourceId.startsWith("accounts/")
      ? creds.promotionDataSourceId
      : `accounts/${creds.accountId}/dataSources/${creds.promotionDataSourceId}`;
    const url = `${MERCHANT_BASE}/promotions/v1/accounts/${encodeURIComponent(creds.accountId)}/promotions:insert`;

    const isPercent = promo.discountType === "percent";
    const defaultTitle = isPercent
      ? `-${promo.value}% sur votre porte-clé audio personnalisé VOSEKKO (code ${promo.code})`
      : `-${(promo.value / 100).toFixed(2).replace(".", ",")} € sur votre porte-clé audio personnalisé VOSEKKO (code ${promo.code})`;

    const nowMs = Date.now();
    const startMs = Date.parse(promo.startsAt);
    const effectiveEndIso = promo.active
      ? new Date(promo.endsAt).toISOString()
      : new Date(Math.max(startMs + 1000, nowMs)).toISOString();

    // Adapter `productApplicability` et `itemIdInclusion` aux références réellement éligibles dans le catalogue Merchant :
    // - Si `applicableSkuIds` cible une seule référence (QR seul ou NFC seul), on utilise `SPECIFIC_PRODUCTS` avec `itemIdInclusion` correspondant.
    // - Si les deux références du catalogue sont éligibles, on cible explicitement `SPECIFIC_PRODUCTS` avec les deux `offerId` (`vosekko-porte-cle-qr`, `vosekko-porte-cle-qr-nfc`).
    const eligibleOfferIds =
      Array.isArray(promo.applicableSkuIds) && promo.applicableSkuIds.length === 1
        ? promo.applicableSkuIds[0] === "porte_clef_nfc"
          ? ["vosekko-porte-cle-qr-nfc"]
          : ["vosekko-porte-cle-qr"]
        : ["vosekko-porte-cle-qr", "vosekko-porte-cle-qr-nfc"];

    const body = {
      dataSource,
      promotion: {
        promotionId,
        contentLanguage: "fr",
        targetCountry: "FR",
        redemptionChannel: ["ONLINE"],
        attributes: {
          productApplicability: "SPECIFIC_PRODUCTS",
          itemIdInclusion: eligibleOfferIds,
          offerType: "GENERIC_CODE",
          genericRedemptionCode: promo.code,
          longTitle: (promo.longTitle || defaultTitle).slice(0, 60),
          couponValueType: isPercent ? "PERCENT_OFF" : "MONEY_OFF",
          promotionDestinations: ["FREE_LISTINGS"],
          promotionUrl: `${SITE_URL}/produit`,
          ...(isPercent
            ? { percentOff: String(Math.round(promo.value)) }
            : {
                moneyOffAmount: {
                  amountMicros: String(Math.round(promo.value) * 10_000),
                  currencyCode: "EUR",
                },
              }),
          ...(promo.minAmountCents > 0
            ? {
                minimumPurchaseAmount: {
                  amountMicros: String(Math.round(promo.minAmountCents) * 10_000),
                  currencyCode: "EUR",
                },
              }
            : {}),
          promotionEffectiveTimePeriod: {
            startTime: new Date(startMs).toISOString(),
            endTime: effectiveEndIso,
          },
        },
      },
    };

    const { status, ok, json, rawText } = await fetchWithRetry(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!ok) {
      return {
        status: "error",
        httpStatus: status,
        promotionId,
        message: `HTTP ${status}: ${rawText.slice(0, 240)}`,
      };
    }

    // Ne jamais annoncer une désactivation (ou une activation) comme effective (`processed`/`live`) avant confirmation par `promotionStatus` de Google :
    // tant que Google n'a pas traité la mise à jour, l'état renvoyé par `promotions:insert` est `"transmitted"`.
    const promoStatus = (json.promotionStatus ?? {}) as Record<string, unknown>;
    const dests = Array.isArray(promoStatus.destinationStatuses)
      ? (promoStatus.destinationStatuses as Array<Record<string, unknown>>)
      : [];
    let state: PromoCodeDoc["merchantStatus"] = "transmitted";
    for (const d of dests) {
      const s = String(d.status ?? "");
      if (s === "LIVE") state = "live";
      else if (s === "APPROVED" && state !== "live") state = "approved";
      else if (s === "REJECTED" || s === "DISAPPROVED") state = "disapproved";
      else if (s === "UNDER_REVIEW" || s === "PENDING") state = "processed";
    }
    return {
      status: state,
      httpStatus: status,
      promotionId,
      message: !promo.active
        ? `Demande de clôture transmise à Google Merchant Promotions (statut Google actuel : ${state}).`
        : undefined,
    };
  } catch (err) {
    return {
      status: "error",
      httpStatus: 0,
      promotionId,
      message: (err as Error).message,
    };
  }
}
