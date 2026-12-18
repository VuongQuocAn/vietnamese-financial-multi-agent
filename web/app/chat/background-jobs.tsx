"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { api, type Session } from "@/lib/api";
import "./background-jobs.css";

export type Pin = {
  document: string;
  attempt?: string | null;
  filing?: string | null;
  stage?: string;
  qa_ready?: boolean;
  page_count?: number;
  completed_pages?: number;
  coverage?: import("@/lib/documents").Coverage;
};
export type ChatSession = Omit<Session, "reports"> & { reports?: Pin[] };

export function processing(pin: Pin) {
  return (
    ["queued", "processing", "indexing"].includes(pin.stage ?? "") ||
    (pin.stage === "ready" && pin.qa_ready === false)
  );
}

type Watch = { session: string; document: string };
type Toast = { session: string; ready: boolean };
export function trackBackground(
  prefix: string,
  sessions: ChatSession[],
  current: string,
) {
  const watch: Watch[] = [];
  for (const s of sessions)
    for (const r of s.reports ?? [])
      if (processing(r)) watch.push({ session: s.id, document: r.document });
  const key = prefix + "pdf-jobs";
  const old = sessionStorage.getItem(key) ?? "[]";
  const next = JSON.stringify(watch);
  if (next !== old) {
    if (watch.length) sessionStorage.setItem(key, next);
    else sessionStorage.removeItem(key);

    const before = JSON.parse(old) as Watch[];
    if (before.some((r) => r.session === current)) {
      const report = sessions
        .find((s) => s.id === current)
        ?.reports?.find(
          (r) =>
            before.some(
              (b) => b.session === current && b.document === r.document,
            ) && !processing(r),
        );
      if (report?.qa_ready)
        window.dispatchEvent(
          new CustomEvent("ft-completed", {
            detail: { session: current, ready: !report.coverage?.partial },
          }),
        );
    }
  }
  window.dispatchEvent(new Event("ft-watch"));
}

// Only the opaque identities of active Chat attachments survive navigation.
// An open conversation already has its own live progress stream.
export function BackgroundJobs({ prefix }: { prefix: string }) {
  const path = usePathname();
  const [toast, show] = useState<Toast>();
  useEffect(() => {
    const key = prefix + "pdf-jobs";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0,
      revision = 0;
    function schedule() {
      clearTimeout(timer);
      timer = undefined;
      const order = ++revision;
      if (document.hidden || !sessionStorage.getItem(key) || failures >= 4)
        return;
      timer = setTimeout(
        async () => {
          const watch = JSON.parse(
            sessionStorage.getItem(key) || "[]",
          ) as Watch[];
          const current =
            location.pathname === "/chat"
              ? new URLSearchParams(location.search).get("session")
              : null;
          if (!watch.some((w) => w.session !== current)) {
            timer = undefined;
            return;
          }
          try {
            const rows = await api<ChatSession[]>("/sessions");
            if (revision !== order) return;
            failures = 0;
            const remaining = watch.filter((w) => {
              if (w.session === current) return true;
              const pin = rows
                .find((s) => s.id === w.session)
                ?.reports?.find((r) => r.document === w.document);
              if (!pin) return false;
              if (processing(pin)) return true;
              show({
                session: w.session,
                ready: !!pin.qa_ready && !pin.coverage?.partial,
              });
              return false;
            });
            if (remaining.length)
              sessionStorage.setItem(key, JSON.stringify(remaining));
            else sessionStorage.removeItem(key);
            window.dispatchEvent(
              new CustomEvent("ft-background", { detail: rows }),
            );
          } catch {
            if (order !== revision) return;
            failures++;
          }
          schedule();
        },
        5000 * 2 ** failures,
      );
    }
    function wake() {
      failures = 0;
      schedule();
    }
    function completed(e: Event) {
      show((e as CustomEvent<Toast>).detail);
    }
    wake();
    let lastSession = location.search;
    function changed() {
      if (location.search !== lastSession || !timer) {
        lastSession = location.search;
        wake();
      }
    }
    window.addEventListener("ft-watch", changed);
    window.addEventListener("ft-completed", completed);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      revision++;
      clearTimeout(timer);
      window.removeEventListener("ft-watch", changed);
      window.removeEventListener("ft-completed", completed);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [prefix, path]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => show(undefined), 8000);
    return () => clearTimeout(timeout);
  }, [toast]);
  if (!toast) return null;
  const Icon = toast.ready ? CheckCircle2 : CircleAlert;
  return (
    <aside role="status" className="pdf-toast">
      <Icon size={20} aria-hidden />
      <a href={"/chat?session=" + encodeURIComponent(toast.session)}>
        {toast.ready ? "Báo cáo đã sẵn sàng" : "Báo cáo cần kiểm tra"} · Mở hội
        thoại
      </a>
      <button
        type="button"
        onClick={() => show(undefined)}
        aria-label="Đóng thông báo"
      >
        <X size={17} />
      </button>
    </aside>
  );
}
