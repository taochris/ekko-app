import { ADMIN_EMAILS, ADMIN_UIDS, getTrustedServerOrigin } from "./adminAuth";
import {
  getCapsule,
  markCapsulePaid,
  markCapsulePaidAwaitingSelection,
  updateCapsule,
} from "./capsules";
import { sendKeychainOrderEmails } from "./order-emails";

export interface AdminTestBypassResult {
  status: "paid" | "paid_awaiting_selection" | "processing" | "ready";
  triggered: boolean;
  isTestOrder: true;
}

/**
 * Exécute directement côté serveur (sans appel HTTP intermédiaire) la validation d'une commande de test administrateur :
 * - Vérifie que la capsule existe, qu'elle est marquée `isTestOrder === true` et qu'elle appartient bien à l'administrateur authentifié (`adminUid` / `adminEmail`)
 * - Ne consomme jamais les coupons promotionnels des clients
 * - Vérifie le succès effectif de la mise à jour Firestore avant de retourner la confirmation (ne masque aucune erreur de persistance)
 */
export async function executeAdminTestBypassClaim(params: {
  capsuleId: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<AdminTestBypassResult> {
  const { capsuleId, adminUid, adminEmail } = params;
  const capsule = await getCapsule(capsuleId);
  if (!capsule) {
    throw new Error("Capsule introuvable.");
  }

  const normalizedOwnerEmail = (capsule.customerEmail ?? "").trim().toLowerCase();
  const normalizedAdminEmail = (adminEmail ?? "").trim().toLowerCase();
  const ownedByAdmin =
    capsule.uid === adminUid ||
    ADMIN_UIDS.has(capsule.uid) ||
    (Boolean(normalizedOwnerEmail) &&
      (normalizedOwnerEmail === normalizedAdminEmail || ADMIN_EMAILS.has(normalizedOwnerEmail)));

  if (!ownedByAdmin || capsule.isTestOrder !== true) {
    throw new Error(
      "Accès refusé : le contournement de test est strictement réservé aux capsules de test appartenant à l'administrateur authentifié."
    );
  }

  if (
    capsule.status === "ready" ||
    capsule.status === "processing" ||
    capsule.status === "paid" ||
    capsule.status === "paid_awaiting_selection"
  ) {
    return { status: capsule.status, triggered: false, isTestOrder: true };
  }

  if (capsule.advancePayment) {
    await markCapsulePaidAwaitingSelection(capsuleId, "admin-test-bypass");
    const verified = await getCapsule(capsuleId);
    if (!verified || verified.status !== "paid_awaiting_selection") {
      throw new Error("La persistance du statut paid_awaiting_selection a échoué.");
    }
    return { status: "paid_awaiting_selection", triggered: false, isTestOrder: true };
  }

  await markCapsulePaid(capsuleId, "admin-test-bypass");
  await updateCapsule(capsuleId, { isTestOrder: true });

  const verified = await getCapsule(capsuleId);
  if (!verified || (verified.status !== "paid" && verified.status !== "processing" && verified.status !== "ready")) {
    throw new Error("La persistance du statut paid de la capsule de test a échoué.");
  }

  const trustedOrigin = getTrustedServerOrigin();
  fetch(`${trustedOrigin}/api/capsules/${capsuleId}/process`, {
    method: "POST",
    headers: { "x-internal-trigger": "dev-claim" },
  }).catch((e) => console.error("[adminTestBypass] trigger process failed:", e));

  if (capsule.productType === "porteClef") {
    const qrUrl = `${trustedOrigin}/capsule/${capsuleId}`;
    await sendKeychainOrderEmails({
      capsuleId,
      engraveName: capsule.engraveName ?? "",
      format: capsule.format ?? "etiquette-rect",
      qrUrl,
      shippingName: capsule.shippingName || "[TEST ADMIN]",
      shippingAddress: capsule.shippingAddress ?? "",
      customerPhone: capsule.customerPhone ?? "",
      customerEmail: capsule.customerEmail ?? "",
      amount:
        capsule.billedAmountCents ??
        ((capsule.nfcEnabled ? 2790 : 2490) + (capsule.smartSearchEnabled ? 300 : 0)),
      engravingFont: capsule.engravingFont ?? "Georgia, serif",
      nfcEnabled: capsule.nfcEnabled ?? false,
    }).catch((e) => console.error("[adminTestBypass] sendKeychainOrderEmails:", e));
  }

  return { status: "paid", triggered: true, isTestOrder: true };
}
