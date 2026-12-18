"use client";
import { MessagesSquare, Network } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAccount } from "./account";
import { api } from "@/lib/api";
export function ReportActions({
  id,
  attempt,
  turn,
  scope,
}: {
  id: string;
  attempt: string;
  scope?: "public" | "personal";
  turn?: { session: string; run: string; citation: string };
}) {
  const router = useRouter();
  const { mode, openLogin, publicOnly } = useAccount();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open(action: string) {
    if (mode === "guest" && action === "chat") return openLogin();
    setBusy(true);
    setError("");
    try {
      if (mode === "user" && scope === "public" && action === "chat") {
        const session = await api<{ id: string }>("/sessions", {
          method: "POST",
        });
        await api("/sessions/" + session.id + "/documents", {
          method: "POST",
          body: JSON.stringify([id]),
        });
        router.push("/chat?session=" + encodeURIComponent(session.id));
        return;
      }
      const result = await api<{ url: string }>(
        `/reports/${id}/${attempt}/${action}`,
        { method: "POST" },
      );
      const target = new URL(result.url, location.origin);
      if (action === "graph" && turn) {
        for (const [key, value] of Object.entries(turn))
          target.searchParams.set(key, value);
      }
      if (publicOnly) target.searchParams.set("guest", "1");
      location.assign(target.href);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="report-actions">
      <button
        disabled={busy}
        className="button"
        title="Hỏi về báo cáo này"
        onClick={() => open("chat")}
      >
        <MessagesSquare size={17} aria-hidden="true" />
        <span className="action-label">Hỏi về báo cáo này</span>
      </button>
      <button
        disabled={busy}
        className="button"
        title="Khám phá EF-EG 3D"
        onClick={() => open("graph")}
      >
        <Network size={17} aria-hidden="true" />
        <span className="action-label">EF-EG 3D</span>
      </button>
      {busy && <span role="status">Đang mở chỉ mục…</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
