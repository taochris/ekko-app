"use client";

import { useState } from "react";

const MAX_DIM = 1600;

async function shrinkPhoto(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIM / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return blob ? new File([blob], "avis.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export default function ReviewForm({ token, defaultName }: { token: string; defaultName: string }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [name, setName] = useState(defaultName);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const field: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(201,169,110,0.25)",
    borderRadius: 12, padding: "12px 14px", color: "#f0e8d8", fontFamily: "Georgia, serif", fontSize: 15,
  };
  const label: React.CSSProperties = { display: "block", margin: "18px 0 6px", fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: "#c9a96e" };

  if (done) {
    return (
      <div style={{ textAlign: "center", padding: "24px 0" }}>
        <p style={{ fontSize: 34, margin: "0 0 12px", color: "#c9a96e" }}>✦</p>
        <p style={{ fontSize: 20, margin: "0 0 10px" }}>Merci pour votre avis !</p>
        <p style={{ fontSize: 14, color: "rgba(240,232,216,0.7)", lineHeight: 1.7 }}>Il sera relu puis publié sur notre site dans les prochains jours.</p>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!rating) return setError("Choisissez une note entre 1 et 5 étoiles.");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("token", token);
      fd.set("rating", String(rating));
      fd.set("name", name);
      fd.set("text", text);
      if (photo) fd.set("photo", await shrinkPhoto(photo));
      const res = await fetch("/api/avis", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Envoi impossible. Réessayez.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ fontFamily: "Georgia, serif" }}>
      <span style={{ ...label, marginTop: 0 }}>Votre note</span>
      <div role="radiogroup" aria-label="Note" style={{ display: "flex", gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} étoile${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
            style={{ background: "none", border: "none", cursor: "pointer", fontSize: 38, padding: 0, lineHeight: 1, color: n <= (hover || rating) ? "#c9a96e" : "rgba(201,169,110,0.25)" }}
          >
            ★
          </button>
        ))}
      </div>

      <label style={label} htmlFor="rv-name">Votre prénom</label>
      <input id="rv-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={field} required />

      <label style={label} htmlFor="rv-text">Votre avis</label>
      <textarea id="rv-text" value={text} maxLength={1500} rows={6} onChange={(e) => setText(e.target.value)} style={{ ...field, resize: "vertical" }} required placeholder="Qu'avez-vous pensé du porte-clé ? De la qualité, de la gravure, de l'écoute des voix…" />
      <p style={{ margin: "4px 0 0", fontSize: 12, color: "rgba(240,232,216,0.4)", textAlign: "right" }}>{text.length}/1500</p>

      <label style={label} htmlFor="rv-photo">Une photo (facultatif)</label>
      <input id="rv-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} style={{ ...field, padding: 10 }} />
      <p style={{ margin: "6px 0 0", fontSize: 12, color: "rgba(240,232,216,0.45)", lineHeight: 1.6 }}>
        En envoyant votre avis, vous acceptez qu&apos;il soit publié sur vosekko.com avec votre prénom (et votre photo si vous en ajoutez une), après relecture.
      </p>

      {error && <p role="alert" style={{ margin: "16px 0 0", color: "#e58b7a", fontSize: 14 }}>{error}</p>}

      <button type="submit" disabled={busy} style={{ marginTop: 24, width: "100%", background: "#c9a96e", color: "#0d0a0f", border: "none", borderRadius: 999, padding: "15px 24px", fontSize: 15, fontWeight: 700, letterSpacing: "0.06em", cursor: busy ? "wait" : "pointer", opacity: busy ? 0.7 : 1, fontFamily: "inherit" }}>
        {busy ? "Envoi…" : "Envoyer mon avis"}
      </button>
    </form>
  );
}
