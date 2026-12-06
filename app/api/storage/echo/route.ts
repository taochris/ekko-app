import { NextRequest, NextResponse } from "next/server";
import { getAdminBucket, getAdminFirestore } from "../../../lib/firebaseAdmin";
import {
  cleanupExpiredAudioFilesBatch,
  getProtectedStorageReadUrl,
  resolveAuthoritativeExpirationDate,
} from "../../../lib/capsules";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const echoId = req.nextUrl.searchParams.get("echo_id");
  if (!echoId || !/^[a-zA-Z0-9_-]{1,128}$/.test(echoId)) {
    return NextResponse.json({ error: "echo_id manquant ou invalide" }, { status: 400 });
  }

  try {
    const db = getAdminFirestore();
    const bucket = getAdminBucket();

    // 1. Rechercher d'abord par index Firestore (`where("echoId", "==", echoId)`) sans scanner tout le bucket
    const capSnap = await db.collection("capsules").where("echoId", "==", echoId).limit(1).get();
    const capDoc = capSnap.empty ? null : capSnap.docs[0];
    const capData = capDoc ? ((capDoc.data() ?? {}) as Record<string, unknown>) : null;

    if (capDoc && capData) {
      if (capData.status === "expired") {
        return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
      }
      const evaluation = resolveAuthoritativeExpirationDate(capData);
      if (evaluation.metadataComplete && evaluation.effectiveExpiresAt) {
        if (evaluation.effectiveExpiresAt.getTime() <= Date.now() && !evaluation.isKeychain) {
          await cleanupExpiredAudioFilesBatch({ targetCapsuleIds: [capDoc.id] }).catch(() => {});
          return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
        }
      }
    }

    // 2. Localiser les fichiers du dossier `echos/{uid}/{echoId}/` (ou repli legacy si capsule absente de Firestore)
    let echoFiles: ReturnType<typeof bucket.file>[] = [];
    if (capData && typeof capData.uid === "string" && capData.uid.trim()) {
      const [scopedFiles] = await bucket.getFiles({ prefix: `echos/${capData.uid.trim()}/${echoId}/` });
      echoFiles = scopedFiles;
    }
    if (echoFiles.length === 0) {
      const [directFiles] = await bucket.getFiles({ prefix: `echos/${echoId}/` });
      echoFiles = directFiles;
    }
    if (echoFiles.length === 0) {
      const [allFiles] = await bucket.getFiles({ prefix: "echos/" });
      echoFiles = allFiles.filter((f) => f.name.includes(`/${echoId}/`));
    }

    const file = echoFiles.find((f) => /\/audio\.[a-z0-9]+$/.test(f.name));
    if (!file) {
      return NextResponse.json({ error: "Vocapsule introuvable ou expirée" }, { status: 404 });
    }
    const meta = file.metadata?.metadata ?? {};

    // Déterminer la date d'expiration faisant foi (capsule Firestore en priorité, sinon métadonnées Storage)
    let effectiveExpiresIso: string | null =
      (typeof meta.expiresAt === "string" && meta.expiresAt) || null;
    if (capData) {
      const evalRes = resolveAuthoritativeExpirationDate(capData);
      if (evalRes.effectiveExpiresAt) {
        effectiveExpiresIso = evalRes.effectiveExpiresAt.toISOString();
      }
    } else if (meta.capsuleId) {
      const byIdSnap = await db.collection("capsules").doc(String(meta.capsuleId)).get().catch(() => null);
      if (byIdSnap && byIdSnap.exists) {
        const d = (byIdSnap.data() ?? {}) as Record<string, unknown>;
        const evalRes = resolveAuthoritativeExpirationDate(d);
        if (evalRes.effectiveExpiresAt) {
          effectiveExpiresIso = evalRes.effectiveExpiresAt.toISOString();
          if (evalRes.effectiveExpiresAt.getTime() <= Date.now() && !evalRes.isKeychain) {
            await cleanupExpiredAudioFilesBatch({ targetCapsuleIds: [byIdSnap.id] }).catch(() => {});
            return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
          }
        }
      }
    } else if (effectiveExpiresIso && meta.productType !== "porteClef") {
      // Vocapsule très ancienne sans document Firestore mais avec `expiresAt` explicite dans Storage
      const expMs = Date.parse(effectiveExpiresIso);
      if (!Number.isNaN(expMs) && expMs <= Date.now()) {
        await file.delete({ ignoreNotFound: true }).catch(() => {});
        return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
      }
    }

    // Générer une URL signée V4 temporaire (plafonnée à 1h et à `effectiveExpiresIso`) et révoquer tout accès public permanent
    const signedAudioUrl = await getProtectedStorageReadUrl(file, effectiveExpiresIso);

    // Chercher une photo de couverture dans le même dossier echoId
    const folder = file.name.substring(0, file.name.lastIndexOf("/"));
    const coverFile = echoFiles.find(
      (f) => f.name.startsWith(folder + "/") && /\/cover\.(jpg|jpeg|png|webp)$/.test(f.name)
    );
    const coverUrl = coverFile
      ? await getProtectedStorageReadUrl(coverFile, effectiveExpiresIso)
      : null;

    // Chercher les marque-pages associés (bookmarks.json dans le dossier ou dans la capsule Firestore)
    let bookmarks: unknown[] = [];
    const bmFile = echoFiles.find((f) => f.name === `${folder}/bookmarks.json`);
    if (bmFile) {
      try {
        const [bmBuf] = await bmFile.download();
        const parsed = JSON.parse(bmBuf.toString("utf8"));
        if (Array.isArray(parsed?.bookmarks)) {
          bookmarks = parsed.bookmarks;
        }
      } catch {
        // ignore
      }
    } else if (capData && Array.isArray(capData.bookmarks)) {
      bookmarks = capData.bookmarks;
    } else if (meta.capsuleId) {
      try {
        const snap = await db.collection("capsules").doc(String(meta.capsuleId)).get();
        if (snap.exists && Array.isArray(snap.data()?.bookmarks)) {
          bookmarks = snap.data()!.bookmarks;
        }
      } catch {
        // ignore
      }
    }

    return NextResponse.json({
      audioUrl: signedAudioUrl,
      accentColor: (capData?.accentColor as string) ?? meta.accentColor ?? "#c9a96e",
      theme: (capData?.theme as string) ?? meta.theme ?? "deuil",
      expiresAt: effectiveExpiresIso,
      coverUrl,
      bookmarks,
    });
  } catch (err) {
    console.error("[storage/echo]", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
