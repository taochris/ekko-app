import { NextRequest, NextResponse } from "next/server";
import { getAdminBucket, getAdminFirestore } from "../../../lib/firebaseAdmin";
import {
  cleanupExpiredAudioFilesBatch,
  resolveAuthoritativeExpirationDate,
} from "../../../lib/capsules";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const echoId = req.nextUrl.searchParams.get("echoId");
  const download = req.nextUrl.searchParams.get("download") === "1";

  if (!echoId || !/^[a-zA-Z0-9_-]{1,128}$/.test(echoId)) {
    return NextResponse.json({ error: "echoId manquant ou invalide" }, { status: 400 });
  }

  try {
    const db = getAdminFirestore();
    const bucket = getAdminBucket();

    const capSnap = await db.collection("capsules").where("echoId", "==", echoId).limit(1).get();
    const capDoc = capSnap.empty ? null : capSnap.docs[0];
    const capData = capDoc ? ((capDoc.data() ?? {}) as Record<string, unknown>) : null;

    if (capDoc && capData) {
      if (capData.status === "expired") {
        return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
      }
      const evalRes = resolveAuthoritativeExpirationDate(capData);
      if (evalRes.metadataComplete && evalRes.effectiveExpiresAt) {
        if (evalRes.effectiveExpiresAt.getTime() <= Date.now() && !evalRes.isKeychain) {
          await cleanupExpiredAudioFilesBatch({ targetCapsuleIds: [capDoc.id] }).catch(() => {});
          return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
        }
      }
    }

    let candidateFiles: ReturnType<typeof bucket.file>[] = [];
    if (capData && typeof capData.uid === "string" && capData.uid.trim()) {
      const [scoped] = await bucket.getFiles({ prefix: `echos/${capData.uid.trim()}/${echoId}/` });
      candidateFiles = scoped;
    }
    if (candidateFiles.length === 0) {
      const [direct] = await bucket.getFiles({ prefix: `echos/${echoId}/` });
      candidateFiles = direct;
    }
    if (candidateFiles.length === 0) {
      const [allFiles] = await bucket.getFiles({ prefix: "echos/" });
      candidateFiles = allFiles.filter((f) => f.name.includes(`/${echoId}/`));
    }

    const match = candidateFiles.find((f) => /\/audio\.[a-z0-9]+$/.test(f.name));
    if (!match) {
      return NextResponse.json({ error: "Vocapsule introuvable" }, { status: 404 });
    }

    // Révoquer tout accès public permanent éventuel sur l'objet Storage
    if (match.acl && typeof match.acl.delete === "function") {
      match.acl.delete({ entity: "allUsers" }).catch(() => {});
    }

    // Vérifier l'expiration comme sur /api/storage/echo
    const meta = match.metadata?.metadata ?? {};
    if (!capData && meta.expiresAt && meta.productType !== "porteClef") {
      const expires = new Date(String(meta.expiresAt));
      if (expires < new Date()) {
        await match.delete({ ignoreNotFound: true }).catch(() => {});
        return NextResponse.json({ error: "Vocapsule expirée" }, { status: 410 });
      }
    }

    const [buffer] = await match.download();
    const ext = match.name.split(".").pop() ?? "opus";
    const contentType = (match.metadata.contentType as string) ?? "audio/ogg; codecs=opus";
    const filename = `vosekko-${echoId.slice(0, 8)}.${ext}`;

    const uint8 = new Uint8Array(buffer);

    return new NextResponse(uint8, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Content-Disposition": download
          ? `attachment; filename="${filename}"`
          : `inline; filename="${filename}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("[storage/proxy]", err);
    return NextResponse.json({ error: "Erreur proxy" }, { status: 500 });
  }
}
