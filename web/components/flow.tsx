import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Circle,
  LoaderCircle,
  Network,
  GitBranch,
  ClipboardList,
  FileSearch,
  ListChecks,
  Calculator,
  ShieldCheck,
  MessageSquare,
  Maximize2,
  Minimize2,
  CircleAlert,
  CircleX,
  CircleMinus,
} from "lucide-react";
import {
  api,
  FlowEvent,
  Run,
  TraceCard,
  graphLink,
  stateLabel,
} from "@/lib/api";

const steps = [
  ["coordinator", "Coordinator", "Hiểu câu hỏi, chọn đường xử lý"],
  ["eo", "Nghĩa vụ bằng chứng", "Những điều câu hỏi cần chứng minh"],
  ["evidence", "Evidence", "Đọc bảng và văn bản nguồn"],
  ["reasoning", "Reasoning", "Xây dựng kết luận từ dữ kiện"],
  ["calculator", "Calculator", "Tính toán từ toán hạng có nguồn"],
  ["verifier", "Verifier", "Đối chiếu kết luận và bằng chứng"],
  ["final", "Final", "Phát hành phần đã xác minh"],
];
type CardProof = TraceCard["proofs"][number];

// Format the stored decimal text without converting it to a floating point number.
function decimalText(text: string): string {
  const parts = /^([+-]?)(\d+)(?:\.(\d+))?([eE][+-]?\d+)?$/.exec(text);
  if (!parts) return text;
  const [, sign, digits, fraction, exponent] = parts;
  const integer = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return sign.replace("-", "−") + integer + (fraction ? "," + fraction : "") + (exponent ?? "");
}

function ProofCalculation({ proof }: { proof: CardProof }) {
  const operands = proof.operands ?? {};
  // Token substitution only. Parentheses, constants, functions and operand order stay in the expression.
  const tokens = proof.expression.match(/[A-Za-z_]\w*|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?|\*\*|[^\s]/g) ?? [];
  const operators: Record<string, string> = { "+": " + ", "-": " − ", "*": " × ", "/": " ÷ ", "**": "^" };
  function expression(names: boolean) {
    return tokens.map((token, i) => {
      const op = operands[token];
      if (!op) {
        if (token === "-" && (i === 0 || tokens[i - 1] === "(" || tokens[i - 1] in operators)) {
          return "−";
        }
        if (/^[.\d]/.test(token)) return decimalText(token.replaceAll("_", ""));
        return operators[token] ?? token;
      }
      if (names) {
        const label = (op.label || op.role || token).replace(/^\s*\d+[.)]\s+/, "")
          .replace(/^Doanh thu thuần về bán hàng và cung cấp dịch vụ$/iu, "Doanh thu thuần");
        return [label, op.period || op.column].filter(Boolean).join(" ");
      }
      const value = op.value == null ? token : decimalText(String(op.value));
      if (op.scale != null && !/^\+?1(?:\.0+)?$/.test(String(op.scale))) {
        return "(" + value + " × " + decimalText(String(op.scale)) + ")";
      }
      return /^[−+-]/.test(value) ? "(" + value + ")" : value;
    }).join("");
  }
  return (
    <div className="eo-calculation">
      <b>Calculator</b>
      <div>{expression(true)}</div>
      <strong>{expression(false)} = {proof.display}</strong>
      <details>
        <summary>Chi tiết kỹ thuật</summary>
        <code>{proof.expression}</code>
        {Object.entries(operands).map(([key, op]) => (
          <div key={key}>{key} · {[op.label, op.period || op.column, op.value, op.unit].filter(Boolean).join(" · ")}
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
}: {
  focus?: { number: number; seq: number } | null;
  run?: Run;
  events: FlowEvent[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [cards, setCards] = useState<TraceCard[]>([]);
  const [choice, setChoice] = useState<number>();
  const id = run?.id,
    ready = !!run?.result;
  useEffect(() => {
    let active = true;
    if (id && ready)
      api<TraceCard[]>("/runs/" + id + "/obligations")
        .then((rows) => {
          if (active) setCards(rows);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, ready]);
  const owners = useMemo(
    () => focus ? cards.filter(card =>
      card.claims.some(claim => claim.citations.includes(focus.number)),
    ) : [],
    [cards, focus],
  );
  useEffect(() => {
    if (owners.length) {
      setChoice(current => owners.some(card => card.id === current) ? current : owners[0].id);
    }
  }, [owners]);
  const icons = [
    GitBranch,
    ClipboardList,
    FileSearch,
    ListChecks,
    Calculator,
    ShieldCheck,
    MessageSquare,
  ];
  const labels = [
    "Đang lập kế hoạch",
    "Đang lập nghĩa vụ",
    "Đang tìm bằng chứng",
    "Đang suy luận",
    "Đang tính toán",
    "Đang xác minh",
    "Đang lập đáp án",
  ];
  const obligations =
    run?.result?.obligations ||
    [...events].reverse().find((e) => e.obligations?.length)?.obligations ||
    [];
  const proofs =
    run?.result?.calculator_proofs ||
    [...events].reverse().find((e) => e.proofs?.length)?.proofs ||
    [];
  const verdict = [...events]
    .reverse()
    .find((e) => e.stage === "verifier" && e.verdict)?.verdict;
  const last = events[events.length - 1];
  const recovery = events.some(
    (e) => e.stage === "recovery" || (e.recovery_rounds || 0) > 0,
  );
  const evidenceRecovery = events.some(
    (e) => e.stage === "evidence" && (e.recovery_rounds || 0) > 0,
  );
  const reasoningRecovery = events.some(
    (e) => e.stage === "reasoning" && (e.recovery_rounds || 0) > 0,
  );
  const stageState = (id: string) => {
    if (id === "final" && run?.result)
      return run.result.status === "technical_failure" ? "error" : "end";
    if (id === "eo") return obligations.length ? "end" : "waiting";
    return (
      [...events].reverse().find((e) => e.stage === id)?.phase || "waiting"
    );
  };
  return (
    <aside
      className={`flow-panel ${expanded ? "expanded" : ""}`}
      aria-label="Luồng xử lý"
    >
      <div className="panel-title">
        <div>
          <p className="eyebrow">TỪ CÂU HỎI ĐẾN CĂN CỨ</p>
          <h2>Luồng xử lý</h2>
        </div>
        <button
          className="icon-button"
          aria-label={expanded ? "Thu gọn sơ đồ" : "Mở rộng sơ đồ"}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <Link
          title="Khám phá EF-EG"
          className="icon-button"
          href={run ? graphLink(run.session, run) + "&scope=report" : "/graph"}
        >
          <Network size={20} />
        </Link>
      </div>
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
          Final · {stateLabel(run.result.status)}
        </p>
      )}
      <details className="corpus-info">
        <summary>
          {run?.document ? "Bằng chứng từ báo cáo đính kèm" : "Kho bằng chứng"}{" "}
          <span className="tag">
            {run?.state === "waiting_document"
              ? "Chờ chỉ mục của báo cáo"
              : run
                ? "Sẵn sàng"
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
            Nguồn [{focus?.number}] được dùng cho {owners.map((card, index) => (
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
                    ref?.id && ids.includes(ref.id.replace(/^(T\d+)R.*/, "$1"))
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
                      stageState("calculator") === "waiting" && (
                        <small>Calculator chưa được gọi.</small>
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
                      const scope = run!.result?.citations[s.number - 1]?.report || run!.result?.report;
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
                        <b>Verifier</b> ·{" "}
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
                        ? steps.find(([key]) => key === last.stage)?.[2]
                        : ""}{" "}
                      {o.retrieved?.length
                        ? "· Đã tìm " + new Set(o.retrieved).size + " nguồn"
                        : ""}{" "}
                      {o.delivered?.length
                        ? "· Đã chuyển " + new Set(o.delivered).size + " nguồn"
                        : ""}
                    </p>
                  )
                )}
              </div>
            );
          })}
        {!obligations.length && (
          <p className="muted">EO xuất hiện sau khi Coordinator hoàn tất.</p>
        )}
      </section>
      <div className="flow-diagram" data-active-stage={last?.stage || "none"}>
        <svg
          viewBox="0 0 340 530"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10Z" fill="currentColor" />
            </marker>
          </defs>
          {[
            "M85 56V76",
            "M85 132V152",
            "M85 208V228",
            "M85 284V364",
            "M85 420V440",
          ].map((d) => (
            <path key={d} d={d} className="flow-edge" />
          ))}
          {["M244 249H274V300", "M210 300V284"].map((d) => (
            <path
              key={d}
              d={d}
              className={`flow-edge ${stageState("calculator") !== "waiting" ? "used" : "optional"}`}
            />
          ))}
          <path
            d="M246 392H327V182H246"
            className={`flow-edge recovery ${evidenceRecovery ? "used" : "optional"}`}
          />
          <path
            d="M246 392H305V257H246"
            className={`flow-edge recovery ${reasoningRecovery ? "used" : "optional"}`}
          />
        </svg>
        {steps.map(([id, title, hint], index) => {
          const Role = icons[index];
          const status = id === "final" ? run?.result?.status : "";
          return (
            <div
              key={id}
              className={`flow-step step-${id} ${stageState(id)}`}
              data-testid={`step-${id}`}
              data-outcome={status}
            >
              <Role size={19} className="role-symbol" />
              <span className="step-mark">
                {status === "blocked" ? (
                  <CircleMinus size={16} />
                ) : status === "partial" ? (
                  <CircleAlert size={16} />
                ) : status === "technical_failure" ? (
                  <CircleX size={16} />
                ) : stageState(id) === "end" ? (
                  <Check size={15} />
                ) : stageState(id) === "start" ? (
                  <LoaderCircle size={15} />
                ) : (
                  <Circle size={12} />
                )}
              </span>
              <div>
                <strong>{title}</strong>
                <small>
                  {id === "final" && run?.result
                    ? stateLabel(run.result.status)
                    : stageState(id) === "start"
                      ? labels[index]
                      : hint}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      {recovery && (
        <p className="recovery-note">
          ↺ Runtime đã yêu cầu một vòng bổ sung hoặc sửa kết luận.
        </p>
      )}

      {proofs.length > 0 && (
        <details className="trace-detail">
          <summary>Phép tính · {proofs.length} proof</summary>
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
    </aside>
  );
}
