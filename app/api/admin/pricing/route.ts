import { NextRequest, NextResponse } from "next/server";
import { isCronSecretConfigured, verifyAdminRequest } from "../../../lib/adminAuth";
import { getAdminFirestore } from "../../../lib/firebaseAdmin";
import {
  getPricingConfigDoc,
  getPublicPricingSnapshot,
  getStoredMerchantCredentials,
  listPricingHistory,
  listPromoCodes,
  processDueScheduledTransitionsAndQueue,
  runFullCommercialSync,
  saveMerchantCredentials,
  SyncQueueJob,
  SyncStatusState,
  togglePromoCodeActive,
  updateSkuPricingTransaction,
  upsertPromoCode,
} from "../../../lib/pricing";
import {
  inspectMerchantProductStatus,
  registerGcpProjectWithMerchant,
  resolveMerchantServiceAccount,
  syncPublicPromoToMerchant,
} from "../../../lib/googleMerchant";
import { SkuId } from "../../../lib/pricingTypes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur" }, { status: 403 });
  }

  const db = getAdminFirestore();
  const [config, snapshot, history, promos, storedCreds, syncSnap, queueSnap] = await Promise.all([
    getPricingConfigDoc(),
    getPublicPricingSnapshot(),
    listPricingHistory(50),
    listPromoCodes(),
    getStoredMerchantCredentials(),
    db.collection("settings").doc("pricing_sync_status").get(),
    db.collection("pricing_sync_queue").orderBy("createdAt", "desc").limit(20).get().catch(() => null),
  ]);

  const resolvedCreds = resolveMerchantServiceAccount(storedCreds);
  const syncStatus: SyncStatusState | null = syncSnap.exists
    ? (syncSnap.data() as SyncStatusState)
    : null;
  const queue: SyncQueueJob[] = queueSnap
    ? queueSnap.docs.map((d) => d.data() as SyncQueueJob)
    : [];

  return NextResponse.json({
    config,
    snapshot,
    history,
    promos,
    syncStatus,
    queue,
    merchantConfig: {
      configured: resolvedCreds.configured,
      accountId: resolvedCreds.accountId,
      productDataSourceId: resolvedCreds.productDataSourceId,
      promotionDataSourceId: resolvedCreds.promotionDataSourceId,
      developerEmail: resolvedCreds.developerEmail,
      clientEmail: resolvedCreds.clientEmail,
      hasPrivateKey: Boolean(resolvedCreds.privateKey),
      gcpRegisteredAt: storedCreds.gcpRegisteredAt ?? null,
      cronSecretConfigured: isCronSecretConfigured(),
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Accès réservé à l'administrateur" }, { status: 403 });
  }
  const adminEmail = auth.email ?? "admin";

  try {
    const body = await req.json();
    const action = String(body.action ?? "");

    if (action === "updateSku") {
      const skuId = String(body.skuId ?? "") as SkuId;
      const basePriceCents = Number(body.basePriceCents);
      const scheduledSale = body.scheduledSale ?? null;
      const res = await updateSkuPricingTransaction({
        skuId,
        basePriceCents,
        scheduledSale,
        adminEmail,
      });
      const snapshot = await getPublicPricingSnapshot();
      const history = await listPricingHistory(50);
      return NextResponse.json({ ok: true, config: res.config, snapshot, syncStatus: res.syncStatus, history });
    }

    if (action === "upsertPromo") {
      const promo = await upsertPromoCode(body.promo ?? {}, adminEmail);
      const promos = await listPromoCodes();
      return NextResponse.json({ ok: true, promo, promos });
    }

    if (action === "togglePromo") {
      await togglePromoCodeActive(String(body.code ?? ""), Boolean(body.active));
      const promos = await listPromoCodes();
      return NextResponse.json({ ok: true, promos });
    }

    if (action === "syncPromoMerchant") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const promos = await listPromoCodes();
      const target = promos.find((p) => p.code === code);
      if (!target) return NextResponse.json({ error: "Code introuvable" }, { status: 404 });
      const storedCreds = await getStoredMerchantCredentials();
      const res = await syncPublicPromoToMerchant(
        { ...target, syncToMerchantPromotions: true },
        storedCreds
      );
      const db = getAdminFirestore();
      await db.collection("promo_codes").doc(target.code).update({
        syncToMerchantPromotions: true,
        merchantPromotionId: res.promotionId,
        merchantStatus: res.status,
        merchantStatusMessage: res.message ?? null,
        updatedAt: new Date().toISOString(),
      });
      const updatedPromos = await listPromoCodes();
      return NextResponse.json({ ok: true, result: res, promos: updatedPromos });
    }

    if (action === "saveMerchantConfig") {
      await saveMerchantCredentials(body.merchantConfig ?? {}, adminEmail);
      const storedCreds = await getStoredMerchantCredentials();
      const resolved = resolveMerchantServiceAccount(storedCreds);
      return NextResponse.json({
        ok: true,
        merchantConfig: {
          configured: resolved.configured,
          accountId: resolved.accountId,
          productDataSourceId: resolved.productDataSourceId,
          promotionDataSourceId: resolved.promotionDataSourceId,
          developerEmail: resolved.developerEmail,
          clientEmail: resolved.clientEmail,
          hasPrivateKey: Boolean(resolved.privateKey),
          gcpRegisteredAt: storedCreds.gcpRegisteredAt ?? null,
        },
      });
    }

    if (action === "registerGcp") {
      const storedCreds = await getStoredMerchantCredentials();
      const reg = await registerGcpProjectWithMerchant(storedCreds);
      if (reg.ok) {
        await saveMerchantCredentials(
          { gcpRegisteredAt: new Date().toISOString() },
          adminEmail
        );
      }
      return NextResponse.json(reg, { status: reg.ok ? 200 : 400 });
    }

    if (action === "syncNow") {
      // Utilise `processDueScheduledTransitionsAndQueue` pour traiter également les jobs en attente dans `pricing_sync_queue`
      // et lancer `runFullCommercialSync` s'il n'y avait aucun job en file.
      const queueRes = await processDueScheduledTransitionsAndQueue();
      const syncStatus =
        queueRes.retriedJobs > 0 && queueRes.syncStatus?.executed
          ? queueRes.syncStatus
          : await runFullCommercialSync(`manual_admin:${adminEmail}`);
      return NextResponse.json({ ok: true, syncStatus });
    }

    if (action === "inspectMerchantStatus") {
      const storedCreds = await getStoredMerchantCredentials();
      const [qrStatus, nfcStatus] = await Promise.all([
        inspectMerchantProductStatus("vosekko-porte-cle-qr", storedCreds),
        inspectMerchantProductStatus("vosekko-porte-cle-qr-nfc", storedCreds),
      ]);
      const db = getAdminFirestore();
      const syncRef = db.collection("settings").doc("pricing_sync_status");
      const snap = await syncRef.get();
      if (snap.exists) {
        const cur = snap.data() as SyncStatusState;
        if (cur.merchantProducts?.porte_clef_qr) {
          cur.merchantProducts.porte_clef_qr.lifecycleState = qrStatus.lifecycleState;
          cur.merchantProducts.porte_clef_qr.reportingContexts = qrStatus.reportingContexts;
          cur.merchantProducts.porte_clef_qr.itemIssues = qrStatus.itemIssues;
        }
        if (cur.merchantProducts?.porte_clef_nfc) {
          cur.merchantProducts.porte_clef_nfc.lifecycleState = nfcStatus.lifecycleState;
          cur.merchantProducts.porte_clef_nfc.reportingContexts = nfcStatus.reportingContexts;
          cur.merchantProducts.porte_clef_nfc.itemIssues = nfcStatus.itemIssues;
        }
        await syncRef.set(cur);
        return NextResponse.json({ ok: true, syncStatus: cur });
      }
      return NextResponse.json({ ok: true, qrStatus, nfcStatus });
    }

    if (action === "processQueue") {
      const res = await processDueScheduledTransitionsAndQueue();
      return NextResponse.json({ ok: true, ...res });
    }

    return NextResponse.json({ error: `Action inconnue: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Erreur serveur" },
      { status: 400 }
    );
  }
}
