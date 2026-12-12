import { useEffect, useRef, useState } from "react";
import { Activity, Check, Copy, ChevronRight, Sparkles } from "lucide-react";
import { stateLabel } from "@/lib/api";
import { agents } from "@/lib/agent-state";
import { AgentIcon } from "@/components/agent-icon";
import { Mark } from "@/components/navigation";
import { AnswerCitations } from "@/components/citation-preview";
import { brand } from "@/lib/brand";
import type { ChatState } from "./use-chat";

function CopyAnswer({ answer }: { answer: string }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(answer);
          setMessage("Đã sao chép");
        } catch {
          setMessage("Không thể sao chép");
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setMessage(""), 1800);
      }}
      aria-live="polite"
    >
      {message === "Đã sao chép" ? <Check size={15} /> : <Copy size={15} />}
      {message || "Sao chép"}
    </button>
  );
}

export function Conversation({
  chat,
  showDetails,
}: {
  chat: ChatState;
  showDetails: (id?: string) => void;
}) {
  const {
    pane,
    trackScroll,
    runs,
    selected,
    events,
    selectRun,
    setSourceFocus,
    explain,
    sending,
    question,
  } = chat;
  const last = events.at(-1);
  const active =
    last?.phase === "start" && agents.find(([id]) => id === last.stage);
  return (
    <div
      className="chat-scroll"
      ref={pane}
      tabIndex={0}
      role="region"
      aria-label="Tin nhắn"
      onScroll={(e) => trackScroll(e.currentTarget)}
    >
      {runs.map((r, i) => {
        const answer = r.presentation?.answer || r.result?.answer;
        const status = r.result?.status || r.state;
        const pending = ["running", "queued"].includes(status);
        const process = pending && selected === r.id && active;
        return (
          <article
            id={"turn-" + r.id}
            className={"turn" + (r.id === selected ? " active-turn" : "")}
            key={r.id}
          >
            <div className="question-bubble">{r.question}</div>
            <div className="answer-header">
              <Mark size={23} />
              <strong>{brand}</strong>
              <span className={"answer-state " + status} role="status">
                {pending && selected === r.id && !chat.connected
                  ? "Đang kết nối lại…"
                  : stateLabel(status)}
              </span>
            </div>
            {r.result?.answer ? (
              <AnswerCitations
                run={r}
                index={i}
                onSource={(n) => {
                  selectRun(r);
                  setSourceFocus({ run: r.id, number: n, seq: Date.now() });
                }}
              />
            ) : (
              <div className="answer-text" data-testid={`answer-` + i}>
                {process && (
                  <AgentIcon agent={process[0]} phase="active" size={32} />
                )}
                {r.result?.detail ||
                  (status === "blocked" &&
                    r.result?.obligations
                      ?.map((o) => o.reason)
                      .filter(Boolean)
                      .join(" ")) ||
                  (r.state === "waiting_document"
                    ? "Đã lưu câu hỏi. Mở mục báo cáo đính kèm để kiểm tra tiến độ và xác nhận thông tin nếu cần."
                    : pending
                      ? process
                        ? process[2] + "…"
                        : "Đang đối chiếu với báo cáo tài chính…"
                      : "Chưa có câu trả lời được xác minh.")}
              </div>
            )}
            {r.result?.replay_of && (
              <p className="replay-note">Phát lại từ phản hồi đã lưu</p>
            )}
            <div className="answer-actions">
              <button
                className="turn-selector"
                onClick={() => {
                  selectRun(r);
                  showDetails(
                    r.result?.calculator_proofs?.length ? r.id : undefined,
                  );
                }}
              >
                <Activity size={15} />
                {r.result?.calculator_proofs?.length
                  ? "Xem phép tính"
                  : "Luồng xử lý"}
                <ChevronRight size={13} />
              </button>
              {answer && <CopyAnswer answer={answer} />}
              {!!r.result?.answer &&
                !!r.result.citations?.length &&
                (!r.presentation ? (
                  <button
                    type="button"
                    className="explain-action"
                    onClick={() => explain(r.id)}
                  >
                    <Sparkles size={14} />
                    Soạn lời giải thích
                  </button>
                ) : r.presentation.state === "pending" ? (
                  <small role="status">Đang soạn giải thích…</small>
                ) : r.presentation.state === "fallback" ? (
                  <small>Đang hiển thị đáp án đã xác minh.</small>
                ) : null)}
            </div>
            <details className="run-detail">
              <summary>Chi tiết lượt {i + 1}</summary>
              {r.resolved && r.resolved !== r.question && (
                <p>Câu hỏi đủ nghĩa · {r.resolved}</p>
              )}
              {r.model || "gpt-4o-mini"}{" "}
              {r.result?.api && (
                <>
                  {" "}
                  · {r.result.route} ·{" "}
                  {r.result.api
                    .reduce((n, a) => n + (a.usage?.total_tokens || 0), 0)
                    .toLocaleString("vi-VN")}{" "}
                  token ·{" "}
                  {r.result.api.length &&
                  r.result.api.every((a) => a.cost_usd != null)
                    ? r.result.api
                        .reduce((n, a) => n + Number(a.cost_usd), 0)
                        .toFixed(6) + " USD ước tính"
                    : "Chi phí chưa xác định"}{" "}
                  · {r.result.seconds?.toFixed(1)} s
                </>
              )}
            </details>
          </article>
        );
      })}
      {sending && question.trim() && (
        <p className="pending-send" role="status">
          Đang gửi câu hỏi…
        </p>
      )}
    </div>
  );
}
