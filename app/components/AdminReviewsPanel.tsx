"use client";

import { useCallback, useEffect, useState } from "react";
import { getAuth } from "firebase/auth";

interface AdminReview {
  id: string;
  rating: number;
  name: string;
  text: string;
  hasPhoto: boolean;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

const TABS = [
  { key: "pending", label: "À valider" },
  { key: "approved", label: "Publiés" },
  { key: "rejected", label: "Refusés" },
] as const;

export default function AdminReviewsPanel({ accent }: { accent: string }) {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("pending");
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const authHeader = async () => {
    const u = getAuth().currentUser;
    return { Authorization: `Bearer ${u ? await u.getIdToken() : ""}` };
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/reviews", { headers: await authHeader() });
      if (!res.ok) throw new Error();
      setReviews((await res.json()).reviews ?? []);
      setError("");
    } catch {
      setError("Impossible de charger les avis.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = reviews.filter((r) => r.status === tab);

  useEffect(() => {
    visible.filter((r) => r.hasPhoto && !photos[r.id]).forEach(async (r) => {
      const res = await fetch(`/api/admin/reviews?photo=${r.id}`, { headers: await authHeader() });
      if (!res.ok) return;
      const url = URL.createObjectURL(await res.blob());
      setPhotos((p) => ({ ...p, [r.id]: url }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, reviews]);

  const decide = async (id: string, decision: string) => {
    if (decision === "delete" && !confirm("Supprimer définitivement cet avis (et sa photo) ?")) return;
    const res = await fetch("/api/admin/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ id, decision }),
    });
    if (res.ok) load();
    else setError("Action impossible.");
  };

  const pendingCount = reviews.filter((r) => r.status === "pending").length;
  const btn = (bg: string, color: string): React.CSSProperties => ({ background: bg, color, border: "1px solid rgba(255,255,255,0.15)", borderRadius: 999, padding: "7px 16px", fontSize: 13, cursor: "pointer", fontFamily: "Georgia, serif" });

  return (
    <div style={{ margin: "0 0 28px", padding: 20, borderRadius: 20, border: `1px solid ${accent}33`, background: "rgba(255,255,255,0.02)" }}>
      <h2 className="ekko-serif" style={{ margin: "0 0 14px", fontSize: 18, color: "#f0e8d8" }}>
        Avis clients {pendingCount > 0 && <span style={{ background: "#c9a96e", color: "#0d0a0f", borderRadius: 999, padding: "2px 10px", fontSize: 13, marginLeft: 8 }}>{pendingCount} à valider</span>}
      </h2>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} style={btn(tab === t.key ? "#c9a96e" : "transparent", tab === t.key ? "#0d0a0f" : "#f0e8d8")}>
            {t.label} ({reviews.filter((r) => r.status === t.key).length})
          </button>
        ))}
      </div>
      {error && <p style={{ color: "#e58b7a", fontSize: 14 }}>{error}</p>}
      {visible.length === 0 && <p style={{ color: "rgba(240,232,216,0.5)", fontSize: 14 }}>Aucun avis dans cette liste.</p>}
      {visible.map((r) => (
        <div key={r.id} style={{ padding: 14, margin: "0 0 12px", border: "1px solid rgba(201,169,110,0.15)", borderRadius: 14 }}>
          <p style={{ margin: "0 0 6px", color: "#c9a96e", fontSize: 14 }}>
            {"★".repeat(r.rating)}
            <span style={{ opacity: 0.25 }}>{"★".repeat(5 - r.rating)}</span> · {r.name} · {new Date(r.createdAt).toLocaleDateString("fr-FR")}
          </p>
          <p style={{ margin: "0 0 10px", color: "#f0e8d8", fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line" }}>{r.text}</p>
          {r.hasPhoto && photos[r.id] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photos[r.id]} alt="Photo jointe" style={{ maxWidth: 240, maxHeight: 200, borderRadius: 10, display: "block", marginBottom: 10 }} />
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {r.status !== "approved" && <button onClick={() => decide(r.id, "approved")} style={btn("rgba(87,200,138,0.2)", "#57c88a")}>✓ Publier</button>}
            {r.status !== "rejected" && <button onClick={() => decide(r.id, "rejected")} style={btn("rgba(229,139,122,0.15)", "#e58b7a")}>Refuser</button>}
            <button onClick={() => decide(r.id, "delete")} style={btn("transparent", "rgba(240,232,216,0.5)")}>Supprimer</button>
          </div>
        </div>
      ))}
    </div>
  );
}
