import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Network,
  Maximize2,
  Minimize2,
  CircleAlert,
  CircleX,
  CircleMinus,
  X,
} from "lucide-react";
import { agents, agentState } from "@/lib/agent-state";
import { AgentIcon } from "./agent-icon";
import {
  api,
  FlowEvent,
  Run,
  TraceCard,
  graphLink,
  stateLabel,
} from "@/lib/api";

type CardProof = TraceCard["proofs"][number];

// Format the stored decimal text without converting it to a floating point number.
function decimalText(text: string): string {
  const parts = /^([+-]?)(\d+)(?:\.(\d+))?([eE][+-]?\d+)?$/.exec(text);
  if (!parts) return text;
  const [, sign, digits, fraction, exponent] = parts;
  const integer = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (
    sign.replace("-", "−") +
    integer +
    (fraction ? "," + fraction : "") +
    (exponent ?? "")
  );
}

function ProofCalculation({ proof }: { proof: CardProof }) {
  const operands = proof.operands ?? {};
  // Token substitution only. Parentheses, constants, functions and operand order stay in the expression.
  const tokens =
    proof.expression.match(
      /[A-Za-z_]\w*|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?|\*\*|[^\s]/g,
    ) ?? [];
  const operators: Record<string, string> = {
    "+": " + ",
    "-": " − ",
    "*": " × ",
    "/": " ÷ ",
    "**": "^",
  };
  function expression(names: boolean) {
    return tokens
      .map((token, i) => {
        const op = operands[token];
        if (!op) {
          if (
            token === "-" &&
            (i === 0 || tokens[i - 1] === "(" || tokens[i - 1] in operators)
          ) {
            return "−";
          }
          if (/^[.\d]/.test(token))
            return decimalText(token.replaceAll("_", ""));
          return operators[token] ?? token;
        }
        if (names) {
          const label = (op.label || op.role || token)
            .replace(/^\s*\d+[.)]\s+/, "")
            .replace(
              /^Doanh thu thuần về bán hàng và cung cấp dịch vụ$/iu,
              "Doanh thu thuần",
            );
          return [label, op.period || op.column].filter(Boolean).join(" ");
        }
        const value = op.value == null ? token : decimalText(String(op.value));
        if (op.scale != null && !/^\+?1(?:\.0+)?$/.test(String(op.scale))) {
          return "(" + value + " × " + decimalText(String(op.scale)) + ")";
        }
        return /^[−+-]/.test(value) ? "(" + value + ")" : value;
      })
      .join("");
  }
  return (
    <div className="eo-calculation">
      <b>Phép tính</b>
      <div>{expression(true)}</div>
      <strong>
        {expression(false)} = {proof.display}
      </strong>
      <details>
        <summary>Chi tiết kỹ thuật</summary>
        <code>{proof.expression}</code>
        {Object.entries(operands).map(([key, op]) => (
          <div key={key}>
            {key} ·{" "}
            {[op.label, op.period || op.column, op.value, op.unit]
              .filter(Boolean)
              .join(" · ")}
            {op.scale != null && " · Hệ số " + op.scale}
          </div>
        ))}
      </details>
    </div>
  );
}

export default function Flow({
  run,
  events,
  focus,
  close,
  proofRequest,
}: {
  close: () => void;
  proofRequest?: number;
  focus?: { number: number; seq: number } | null;
  run?: Run;
  events: FlowEvent[];
}) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [cards, setCards] = useState<TraceCard[]>([]);
  const [selection, select] = useState<{ id: TraceCard["id"]; seq?: number }>();
  const request = Math.max(focus?.seq ?? 0, proofRequest ?? 0);
  const selected = selection?.seq === request ? selection?.id : undefined;
  const setChoice = (id: TraceCard["id"]) => select({ id, seq: request });
  const id = run?.id,
    ready = !!run?.result;
  useEffect(() => {
    let active = true;
    if (id && ready)
      api<TraceCard[]>("/runs/" + id + "/obligations")
        .then((rows) => {
          if (active) setCards(rows);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    return () => {
      active = false;
    };
  }, [id, ready]);
  const owners = useMemo(
    () =>
      focus
        ? cards.filter((card) =>
            card.claims.some((claim) => claim.citations.includes(focus.number)),
          )
        : [],
    [cards, focus],
  );
  const proofCard =
    proofRequest && proofRequest === request
      ? cards.find((card) => card.proofs.length)
      : undefined;
  const choice = selected ?? proofCard?.id ?? owners[0]?.id;
  const obligations =
    run?.result?.obligations ||
    [...events].reverse().find((e) => e.obligations?.length)?.obligations ||
    [];
  const proofs =
    run?.result?.calculator_proofs ||
    [...events].reverse().find((e) => e.proofs?.length)?.proofs ||
    [];
  useEffect(() => {
    if (!proofRequest || proofRequest !== request) return;
    const detail = document.querySelector<HTMLDetailsElement>(
      ".flow-panel .proof-detail",
    );
    if (!proofCard && detail) detail.open = true;
    (proofCard
      ? document.querySelector(".flow-panel .eo-list")
      : detail
    )?.scrollIntoView({ block: "start" });
  }, [proofRequest, proofCard, request]);
  const verdict = [...events]
    .reverse()
    .find((e) => e.stage === "verifier" && e.verdict)?.verdict;
  const last = events[events.length - 1];
  const recovery = events.some(
    (e) => e.stage === "recovery" || (e.recovery_rounds || 0) > 0,
  );
  return (
    <aside
      className={`flow-panel ${expanded ? "expanded" : ""}`}
      aria-label="Luồng xử lý"
    >
      <div className="panel-title">
        <div>
          <h2>Hoạt động AI</h2>
        </div>
        <button
          className="icon-button resize-flow"
          aria-label={expanded ? "Thu gọn sơ đồ" : "Mở rộng sơ đồ"}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <Link
          title="Khám phá EF-EG"
          aria-label="Khám phá EF-EG"
          prefetch={false}
          className="icon-button"
          href={run ? graphLink(run.session, run) + "&scope=report" : "/graph"}
        >
          <Network size={20} />
        </Link>
        <button
          className="icon-button"
          aria-label="Đóng luồng xử lý"
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      <div className="activity-content">
        {!run && (
          <p className="muted">
            Chọn một lượt hỏi để xem các bước đã thực hiện.
          </p>
        )}
        {run && <p className="activity-question">{run.question}</p>}
        <div className="flow-diagram" data-active-stage={last?.stage || "none"}>
          {agents.map(([id, title, hint]) => {
            const phase = agentState(id, events, run?.result?.status);
            const label = {
              active: "Đang xử lý",
              idle: run?.result ? "Không có sự kiện" : "Chờ",
              success: id === "verifier" ? "Đã xác minh" : "Hoàn tất",
              transfer: "Chuyển tiếp",
              error:
                id === "final" && run?.result
                  ? stateLabel(run.result.status)
                  : id === "verifier"
                    ? "Chưa xác minh"
                    : "Lỗi",
              review:
                id === "final" && run?.result
                  ? stateLabel(run.result.status)
                  : "Đã kết thúc",
              recovery: "Bổ sung",
            }[phase];
            return (
              <div
                className="flow-step"
                key={id}
                data-testid={"step-" + id}
                data-phase={phase}
              >
                <AgentIcon agent={id} phase={phase} size={40} />
                <div>
                  <strong>{title}</strong>
                  <small>{hint}</small>
                </div>
                {run && <span>{label}</span>}
              </div>
            );
          })}
        </div>
        {failed && <p role="alert">Không tải được chi tiết bằng chứng.</p>}
        {run?.result && (
          <p
            className="flow-outcome"
            data-outcome={run.result.status}
            role="status"
          >
            {run.result.status === "complete" ? (
              <Check size={16} />
            ) : run.result.status === "blocked" ? (
              <CircleMinus size={16} />
            ) : run.result.status === "partial" ? (
              <CircleAlert size={16} />
            ) : (
              <CircleX size={16} />
            )}
            Kết quả · {stateLabel(run.result.status)}
          </p>
        )}
        <details className="corpus-info">
          <summary>
            {run?.document
              ? "Bằng chứng từ báo cáo đính kèm"
              : "Kho bằng chứng"}{" "}
            <span className="tag">
              {run?.state === "waiting_document"
                ? "Chờ chỉ mục của báo cáo"
                : run
                  ? run.document
                    ? "Theo tệp đã chọn"
                    : "Theo phiên"
                  : "Chưa có lượt hỏi"}
            </span>
          </summary>
          <p>
            {run?.state === "waiting_document"
              ? "Câu hỏi sẽ chạy khi mở được chỉ mục của tệp đính kèm."
              : "Báo cáo → OCR → JSON → EF-EG và chỉ mục hybrid."}
          </p>
        </details>
        <section className="eo-list">
          <h3>
            Điều cần chứng minh <span>{obligations.length || "—"}</span>
          </h3>
          {obligations.length > 1 && (
            <div className="eo-tabs" aria-label="Chọn nghĩa vụ">
              {obligations.map((o) => (
                <button
                  key={o.id}
                  aria-pressed={(choice ?? obligations[0].id) === o.id}
                  onClick={() => setChoice(o.id)}
                >
                  EO {o.id}
                </button>
              ))}
            </div>
          )}
          {owners.length > 1 && (
            <p className="eo-citation-owners">
              Nguồn [{focus?.number}] được dùng cho{" "}
              {owners.map((card, index) => (
                <Fragment key={card.id}>
                  {index > 0 && (index === owners.length - 1 ? " và " : ", ")}
                  <button
                    type="button"
                    aria-pressed={choice === card.id}
                    onClick={() => setChoice(card.id)}
                  >
                    EO {card.id}
                  </button>
                </Fragment>
              ))}
            </p>
          )}
          {obligations
            .filter((o) => o.id === (choice ?? obligations[0]?.id))
            .map((o) => {
              const card = cards.find((c) => c.id === o.id);
              const sourceNames = (ids: string[]) =>
                card?.sources
                  .filter((s) => {
                    const ref = run?.result?.citations[s.number - 1] as
                      | { id?: string }
                      | undefined;
                    return (
                      ref?.id &&
                      ids.includes(ref.id.replace(/^(T\d+)R.*/, "$1"))
                    );
                  })
                  .map((s) => "trang " + s.page)
                  .filter((v, i, all) => all.indexOf(v) === i)
                  .join(", ");
              return (
                <div className="obligation-card" key={o.id}>
                  <strong>
                    {(o.needs?.length ? o.needs : [o.goal]).join(" · ")}
                  </strong>
                  <small>
                    {o.status === "verified"
                      ? card?.recovery
                        ? "Đã xác minh sau lượt bổ sung"
                        : "Đã xác minh" + (card ? " ở lượt đầu" : "")
                      : o.reason || "Đang đối chiếu"}
                  </small>
                  {card ? (
                    <>
                      {card.steps.map((step) => (
                        <p key={step.phase}>
                          <b>
                            {step.phase === "initial"
                              ? "Lượt đầu"
                              : "Lượt bổ sung"}
                          </b>
                          {" · "}
                          {step.retrieval.length
                            ? "Evidence tìm thấy nguồn ở " +
                              sourceNames(step.retrieval) +
                              ". "
                            : "Evidence truy hồi " +
                              step.retrieval_count +
                              " nguồn. "}
                          {step.context.length
                            ? "Reasoning được đọc nguồn ở " +
                              sourceNames(step.context) +
                              "."
                            : card.sources.length
                              ? "Nguồn dùng cho Final chưa có trong ngữ cảnh lượt này."
                              : "Đã chuyển " +
                                step.context_count +
                                " nguồn vào ngữ cảnh."}
                        </p>
                      ))}
                      {card.missing.length > 0 && (
                        <p>
                          <b>Thiếu ở lượt trước</b> ·{" "}
                          {Array.from(new Set(card.missing)).join(" ")}
                        </p>
                      )}
                      {run?.result &&
                        !proofs.length &&
                        agentState("calculator", events) === "idle" && (
                          <small>Chưa ghi nhận phép tính.</small>
                        )}
                      {card.proofs.map((p, i) => (
                        <ProofCalculation key={i} proof={p} />
                      ))}
                      {run?.result?.route === "MH" &&
                        card.claims.map((c, i) => (
                          <p key={i}>
                            <b>Ý đã xác minh</b> · {c.answer}{" "}
                            {c.citations.map((n) => "[" + n + "]").join("")}
                          </p>
                        ))}
                      {card.pending && (
                        <p>
                          <b>Chưa xác minh</b> · {card.pending}
                        </p>
                      )}
                      {card.sources.map((s) => {
                        const scope =
                          run!.result?.citations[s.number - 1]?.report ||
                          run!.result?.report;
                        const url = scope
                          ? `/evidence/${scope.document}?${new URLSearchParams({ page: String(s.page), attempt: scope.attempt, run: run!.id, session: run!.session, citation: String(s.number - 1) })}`
                          : graphLink(run!.session, run!, s.number - 1);
                        return (
                          <div
                            className={
                              "eo-source" +
                              (focus?.number === s.number ? " focused" : "")
                            }
                            key={s.number}
                          >
                            <a href={url}>
                              [{s.number}] {s.report} · Trang {s.page} ↗
                            </a>
                            <div>
                              {[s.title, s.row?.[0], s.column, s.excerpt]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                        );
                      })}
                      {card.checks.length > 0 && (
                        <p>
                          <b>Xác minh</b> ·{" "}
                          {Array.from(new Set(card.checks)).join(" ")}
                        </p>
                      )}
                      {card.choices.length > 0 && (
                        <details>
                          <summary>Chi tiết lựa chọn của Reasoning</summary>
                          {card.choices.map((c, i) => (
                            <p key={i}>
                              {c.answer} · {c.sources.join(", ")}
                            </p>
                          ))}
                        </details>
                      )}
                    </>
                  ) : (
                    !ready && (
                      <p>
                        {last?.phase === "start"
                          ? agents.find(([key]) => key === last.stage)?.[2]
                          : ""}{" "}
                        {o.retrieved?.length
                          ? "· Đã tìm " + new Set(o.retrieved).size + " nguồn"
                          : ""}{" "}
                        {o.delivered?.length
                          ? "· Đã chuyển " +
                            new Set(o.delivered).size +
                            " nguồn"
                          : ""}
                      </p>
                    )
                  )}
                </div>
              );
            })}
          {!obligations.length && (
            <p className="muted">
              Các yêu cầu bằng chứng sẽ hiện khi có dữ liệu.
            </p>
          )}
        </section>
        {recovery && (
          <p className="recovery-note">
            ↺ Runtime đã yêu cầu một vòng bổ sung hoặc sửa kết luận.
          </p>
        )}

        {proofs.length > 0 && (
          <details className="trace-detail proof-detail">
            <summary>Phép tính · {proofs.length}</summary>
            {proofs.map((p) => (
              <p key={p.id}>
                <code>{p.expression}</code>
                <br />
                {p.display}
                <small>
                  {run?.result?.published_proofs?.includes(p.id)
                    ? "Đã dùng trong Final"
                    : "Chưa được phát hành"}
                </small>
              </p>
            ))}
          </details>
        )}
        {!!verdict && (
          <details className="trace-detail">
            <summary>Quyết định xác minh thực tế</summary>
            <pre>{JSON.stringify(verdict, null, 2)}</pre>
          </details>
        )}
        <p className="flow-foot">
          Trạng thái lấy từ các bước runtime thực sự thực thi.
        </p>
      </div>
    </aside>
  );
}
