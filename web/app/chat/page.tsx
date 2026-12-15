"use client";
import { AccountButton, useAccount } from "@/components/account";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  PanelLeftOpen,
  Menu,
  ChevronRight,
  Network,
  SquarePen,
  ArrowUpRight,
  Search,
  ChartNoAxesColumn,
  Calculator,
} from "lucide-react";
import { useChat } from "./use-chat";
import { History } from "./history";
import { Composer } from "./composer";
import { Conversation } from "./conversation";
import { Mark, ThemeButton } from "@/components/navigation";
import dynamic from "next/dynamic";
import type { Explore } from "@/components/answer";
import { deletedSource, type Run } from "@/lib/api";
import { publicText } from "@/lib/reading";
import "./reading.css";
import "./evidence.css";
import { brand, prompts } from "@/lib/brand";
import "./chat.css";
import "./activity.css";

const Flow = dynamic(() => import("@/components/flow"), { ssr: false });
const Viewer = dynamic(
  () => import("@/components/evidence-viewer").then((m) => m.EvidenceViewer),
  { ssr: false },
);
const compact = "(max-width: 1000px)";
function subscribe(cb: () => void) {
  const query = matchMedia(compact);
  query.addEventListener("change", cb);
  return () => query.removeEventListener("change", cb);
}
function isCompact() {
  return matchMedia(compact).matches;
}
const examples = [Search, ChartNoAxesColumn, Calculator];

export default function Chat() {
  const chat = useChat();
  const { mode } = useAccount();
  const { selected, current, scope, runs, loading, events, sending } = chat;
  const mobile = useSyncExternalStore(subscribe, isCompact, () => false);
  const [collapsed, collapse] = useState(false);
  const nav = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mobile && new URLSearchParams(location.search).has("history"))
      nav.current?.showModal();
  }, [mobile]);
  const [view, setView] = useState<{
    id: string;
    flow?: Explore;
    source?: number;
    request?: number;
  }>();
  if (view && view.id !== selected) setView(undefined);
  const visible = view?.id === selected ? view : undefined;
  const side = !mobile && !collapsed && !visible?.source;
  const scroll = useRef(0);
  function explore(run: Run, flow: Explore) {
    chat.selectRun(run);
    setView({ id: run.id, flow });
  }
  function open(run: Run, n: number) {
    if (deletedSource(run, n)) {
      chat.setError("Tài liệu nguồn đã bị xóa và không còn khả dụng.");
      return;
    }
    if (!visible?.source) scroll.current = chat.pane.current?.scrollTop || 0;
    chat.selectRun(run);
    setView({
      id: run.id,
      flow: visible?.id === run.id ? visible.flow : undefined,
      source: n,
      request: performance.now(),
    });
  }
  function closeViewer() {
    setView(visible?.flow ? { id: selected, flow: visible.flow } : undefined);
    requestAnimationFrame(() => {
      if (chat.pane.current) chat.pane.current.scrollTop = scroll.current;
    });
  }
  const empty = !loading && !runs.length;
  return (
    <div className="workspace">
      {side && (
        <History chat={chat} mobile={false} close={() => collapse(true)} />
      )}
      {mobile && (
        <dialog
          className="drawer"
          ref={nav}
          aria-label="Lịch sử và điều hướng"
          onClick={(e) => {
            if (e.currentTarget === e.target) nav.current?.close();
          }}
        >
          <History chat={chat} mobile close={() => nav.current?.close()} />
        </dialog>
      )}
      <main className={"chat-panel" + (empty ? " start-chat" : "")}>
        <header className="chat-header">
          {!side && (
            <button
              className="icon-button"
              aria-label={mobile ? "Mở lịch sử" : "Mở thanh bên"}
              onClick={() =>
                mobile ? nav.current?.showModal() : collapse(false)
              }
            >
              {mobile ? <Menu size={21} /> : <PanelLeftOpen size={19} />}
            </button>
          )}
          <h1>
            {(scope?.title &&
              publicText(scope.title, "Hội thoại về báo cáo")) ||
              (mobile ? brand : "Hội thoại mới")}
          </h1>
          {!side && (
            <>
              <button
                className="icon-button"
                title="Cuộc trò chuyện mới"
                aria-label="Cuộc trò chuyện mới"
                disabled={sending || loading}
                onClick={chat.newSession}
              >
                <SquarePen size={18} />
              </button>
              {mode === "local" ? <ThemeButton /> : <AccountButton />}
            </>
          )}
          {current && (
            <button
              className="open-activity"
              aria-label="Mở luồng xử lý"
              onClick={() => explore(current, {})}
            >
              <Network size={17} />
              <span>Sơ đồ tác nhân</span>
              <ChevronRight size={15} />
            </button>
          )}
        </header>
        {loading ? (
          <div className="loading-chat" role="status">
            <Mark /> Đang mở hội thoại…
          </div>
        ) : null}
        {empty ? (
          <div className="chat-intro">
            <div className="brand-orbit">
              <Mark size={49} />
            </div>
            <h2>
              {scope?.reports?.length
                ? "Bạn muốn hỏi gì về báo cáo?"
                : "Bạn muốn tìm hiểu điều gì?"}
            </h2>
            <p>
              {scope?.reports?.length
                ? "Đọc chỉ tiêu, so sánh các kỳ hoặc kiểm tra một phép tính."
                : "Đặt câu hỏi về báo cáo tài chính và kiểm tra từng nguồn trích dẫn."}
            </p>
          </div>
        ) : !loading ? (
          <Conversation chat={chat} explore={explore} open={open} />
        ) : null}
        <Composer chat={chat} />
        {empty && !chat.readOnly && !scope?.reports?.length && (
          <div className="suggestions">
            {prompts.map(([label, q], i) => {
              const Icon = examples[i];
              return (
                <button
                  key={label}
                  onClick={() => {
                    chat.setQuestion(q);
                    document.getElementById("question")?.focus();
                  }}
                >
                  <span>
                    <Icon size={17} />
                    {label}
                    <ArrowUpRight size={16} />
                  </span>
                  {q}
                </button>
              );
            })}
          </div>
        )}
        <p
          className="disclaimer"
          data-private={mode === "user" && !chat.readOnly}
        >
          {mode === "user" && !chat.readOnly
            ? "Nhà cung cấp AI có thể xử lý PDF và câu hỏi của bạn. Hãy kiểm tra số liệu gốc."
            : "Hãy đối chiếu số liệu với báo cáo gốc trước khi sử dụng."}
        </p>
      </main>
      {current && visible?.flow && (
        <Flow
          key={current.id}
          run={current}
          events={events}
          initial={visible.flow}
          hidden={!!visible.source}
          onOpen={(n) => open(current, n)}
          close={() => setView(undefined)}
        />
      )}
      {current && visible?.source && (
        <Viewer
          key={"viewer-" + current.id}
          run={current}
          number={visible.source}
          request={visible.request}
          onOpen={(n) => open(current, n)}
          onClose={closeViewer}
        />
      )}
    </div>
  );
}
