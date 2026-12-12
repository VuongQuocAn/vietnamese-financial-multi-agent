"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  PanelLeftOpen,
  Menu,
  PanelRight,
  Activity,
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
import Flow from "@/components/flow";
import { brand, prompts } from "@/lib/brand";
import "./chat.css";
import "./activity.css";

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
  const {
    selected,
    current,
    scope,
    runs,
    loading,
    events,
    sourceFocus,
    sending,
    busy,
  } = chat;
  const mobile = useSyncExternalStore(subscribe, isCompact, () => false);
  const [collapsed, collapse] = useState(false);
  const [inspect, toggle] = useState<boolean | null>(null);
  const nav = useRef<HTMLDialogElement>(null),
    panel = useRef<HTMLDialogElement>(null);
  const side = !mobile && !collapsed;
  const showPanel = !mobile && (inspect ?? (!!selected && busy));
  const [proof, setProof] = useState<{ id: string; seq: number }>();
  function showDetails(id?: string) {
    setProof(id ? { id, seq: Date.now() } : undefined);
    if (mobile) panel.current?.showModal();
    else toggle(true);
  }
  const activity = (
    <Flow
      key={selected}
      proofRequest={proof?.id === selected ? proof.seq : undefined}
      run={current}
      events={events}
      focus={sourceFocus?.run === selected ? sourceFocus : null}
      close={() => (mobile ? panel.current?.close() : toggle(false))}
    />
  );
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
          <h1 title={scope?.title}>
            {scope?.title || (mobile ? brand : "Hội thoại mới")}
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
              <ThemeButton />
            </>
          )}
          {!showPanel && (
            <button
              className="open-activity"
              aria-label="Mở luồng xử lý"
              onClick={() => showDetails()}
            >
              <Activity size={17} />
              <span>Hoạt động AI</span>
              <PanelRight size={15} />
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
          <Conversation chat={chat} showDetails={showDetails} />
        ) : null}
        <Composer chat={chat} />
        {empty && !scope?.reports?.length && (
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
        <p className="disclaimer">
          Hãy đối chiếu số liệu với báo cáo gốc trước khi sử dụng.
        </p>
      </main>
      {mobile ? (
        <dialog
          className="drawer inspector"
          aria-label="Hoạt động AI"
          ref={panel}
          onClick={(e) => {
            if (e.currentTarget === e.target) panel.current?.close();
          }}
        >
          {activity}
        </dialog>
      ) : showPanel ? (
        activity
      ) : null}
    </div>
  );
}
