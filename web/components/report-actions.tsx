"use client";
import { useState } from "react";
import { api } from "@/lib/api";
export function ReportActions({
  id,
  attempt,
  turn,
}: {
  id: string;
  attempt: string;
  turn?: { session: string; run: string; citation: string };
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open(action: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ url: string }>(
        `/reports/${id}/${attempt}/${action}`,
        { method: "POST" },
      );
      const target = new URL(result.url, location.origin);
      if (action === "graph" && turn) {
        for (const [key, value] of Object.entries(turn))
          target.searchParams.set(key, value);
      }
      location.assign(target.href);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="form-actions">
      <button disabled={busy} className="button" onClick={() => open("chat")}>
        Hỏi về báo cáo này
      </button>
      <button disabled={busy} className="button" onClick={() => open("graph")}>
        EF-EG 3D
      </button>
      {busy && <span role="status">Đang mở chỉ mục…</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
