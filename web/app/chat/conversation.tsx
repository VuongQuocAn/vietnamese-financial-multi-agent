import { AnswerFeedback } from "./feedback";
import { Network } from "lucide-react";
import Link from "next/link";
import { stateLabel, type Run } from "@/lib/api";
import { agents, snapshot } from "@/lib/agent-state";
import { AgentIcon } from "@/components/agent-icon";
import { Mark } from "@/components/navigation";
import { Answer, type Explore } from "@/components/answer";
import { publicText } from "@/lib/reading";
import { brand } from "@/lib/brand";
import { coverageMessage } from "@/lib/documents";
import type { ChatState } from "./use-chat";
export function Conversation({
  chat,
  explore,
  open,
}: {
  chat: ChatState;
  explore: (run: Run, selection: Explore) => void;
  open: (run: Run, n: number) => void;
}) {
  const { pane, trackScroll, runs, selected, events, sending, question } = chat;
  const { last, obligations, retrieved } = snapshot(events);
  const active = agents.find(([id]) => id === last?.stage);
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
        const status = r.result?.status || r.state;
        const pending = ["running", "queued"].includes(status);
        const process = pending && selected === r.id && active;
        return (
          <article
            id={"turn-" + r.id}
            className={"turn" + (r.id === selected ? " active-turn" : "")}
            key={r.id}
          >
            <div className="question-bubble">
              {publicText(r.question, "Câu hỏi về báo cáo")}
            </div>
            <div className="answer-header">
              <Mark size={23} />
              <strong>{brand}</strong>
              <span className={"answer-state " + status} role="status">
                {pending && selected === r.id && !chat.connected
                  ? "Đang kết nối lại…"
                  : stateLabel(status)}
              </span>
            </div>
            {r.result?.coverage?.map((coverage) => coverage.partial && (
              <p className="coverage-warning" key={coverage.document}>
                <strong>Phạm vi câu trả lời</strong> · {coverageMessage(coverage)}{" "}
                {!r.deleted_documents?.includes(coverage.document) && (
                  <Link
                    prefetch={false}
                    href={`/evidence/${encodeURIComponent(coverage.document)}?page=${coverage.missing_pages[0]}&pane=pdf`}
                  >
                    Xem PDF gốc
                  </Link>
                )}
              </p>
            ))}
            {pending ? (
              <button className="progress-link" onClick={() => explore(r, {})}>
                {process ? (
                  <AgentIcon
                    agent={process[0]}
                    phase={last?.phase === "start" ? "active" : "transfer"}
                    size={40}
                  />
                ) : (
                  <Mark size={34} />
                )}
                <span aria-live="polite">
                  <strong>
                    {process
                      ? last?.phase === "start"
                        ? process[2] + "…"
                        : process[1] +
                          " · " +
                          (last?.phase === "error" ? "Có lỗi" : "Đã xử lý")
                      : "Đang xử lý câu hỏi…"}
                  </strong>
                  <small>
                    {selected === r.id && obligations.length
                      ? [
                          obligations.length + " yêu cầu",
                          retrieved ? retrieved + " mục đã tìm" : null,
                          obligations.filter((o) => o.status === "verified")
                            .length + " đã xác minh",
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "Theo dõi các tác nhân"}
                  </small>
                </span>
                <span>
                  <Network size={19} /> Mở sơ đồ
                </span>
              </button>
            ) : (
              <Answer
                run={r}
                index={i}
                onOpen={(n) => open(r, n)}
                explore={(value) => explore(r, value)}
              />
            )}
            {!!r.deleted_documents?.length && (
              <p className="source-removed">
                Tài liệu nguồn đã bị xóa. Các trích dẫn từ tài liệu đó không còn
                khả dụng.
              </p>
            )}
            {chat.scope?.scope === "personal" &&
              r.state === "done" &&
              r.result && <AnswerFeedback run={r} />}
            <details className="run-detail">
              <summary>Chi tiết lượt {i + 1}</summary>
              {r.resolved && r.resolved !== r.question && (
                <p>
                  Câu hỏi đủ nghĩa ·{" "}
                  {publicText(r.resolved, "Câu hỏi về báo cáo")}
                </p>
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
