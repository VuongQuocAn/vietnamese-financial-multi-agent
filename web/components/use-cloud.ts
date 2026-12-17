import { apiUrl } from "@/lib/documents";
import { useEffect, useRef, useState } from "react";
import type { GraphRun } from "@/lib/api";
import type { Cloud, Pin } from "@/lib/cloud";

export function pinParams(pin?: Pin) {
  const q = new URLSearchParams();
  if (pin)
    for (const k of [
      "filing",
      "document",
      "attempt",
      "snapshot_id",
      "document_id",
    ] as const) {
      const value = pin[k];
      if (value) q.set(k, value);
    }
  return q;
}
type Entry = { data: Cloud; run?: GraphRun };
type Result = { key: string; entry?: Entry; error?: string };
async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(apiUrl("/" + path), {
    signal,
    cache: "no-store",
  }).catch(() => {
    throw Error("Mất kết nối. Vui lòng thử lại.");
  });
  if (response.status === 401)
    window.dispatchEvent(new Event("ft:unauthorized"));
  if (!response.ok)
    throw new Error(
      response.status === 409 || response.status === 404
        ? "Nguồn không còn khả dụng hoặc phiên dữ liệu đã thay đổi."
        : "Không tải được dữ liệu. Kiểm tra kết nối hoặc liên kết.",
    );
  return response.json();
}
export function useCloud(key: string, runId = "", session = "") {
  const cache = useRef(new Map<string, Entry>());
  const stamp = [key, runId, session].join("|");
  const [result, set] = useState<Result>();
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController(),
      { signal } = controller;
    let timer: number,
      busy = false;
    async function load() {
      if (busy || signal.aborted) return;
      busy = true;
      clearTimeout(timer);
      const q = new URLSearchParams(key);
      const prev = cache.current.get(stamp);
      const cited = runId && q.has("citation");
      try {
        const data = await get<Cloud>("cloud?" + q, signal),
          run = data.run ?? undefined;
        if (signal.aborted) return;
        if (
          cited &&
          (!run ||
            run.id !== runId ||
            (session && session !== run.session) ||
            !data.citation_map?.[q.get("citation")!])
        )
          throw Error("Trích dẫn không thuộc phiên hoặc tài liệu này.");
        // A fresh server revision gates reuse, including back/forward navigation.
        // Reuse the parsed model only for immutable pins and unchanged availability.
        const reuse =
          prev &&
          prev.data.version === data.version &&
          JSON.stringify(prev.data) === JSON.stringify(data);
        const entry = reuse ? prev : { data, run };
        cache.current.delete(stamp);
        if (cache.current.size >= 8)
          cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(stamp, entry);
        set((old) =>
          old?.entry === entry && old?.key === stamp
            ? old
            : { key: stamp, entry },
        );
        timer = window.setTimeout(
          poll,
          data.indexing ||
            data.pending?.some((p) =>
              ["processing", "queued", "indexing"].includes(p.status),
            )
            ? 2000
            : 30000,
        );
      } catch (error) {
        if (!signal.aborted)
          set({
            key: stamp,
            error:
              error instanceof Error ? error.message : "Không thể mở đồ thị.",
          });
      } finally {
        busy = false;
      }
    }
    function poll() {
      if (!document.hidden) void load();
    }
    void load();
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [stamp, key, runId, session, retry]);
  const valid = result?.key === stamp;
  return {
    entry: valid ? result.entry : undefined,
    previous: result?.entry,
    error: valid ? result.error : undefined,
    refresh: () => refresh((n) => n + 1),
  };
}
