import { useRef, useState, useEffect } from "react";
import { Check, Copy, Network, Play, ListFilter } from "lucide-react";
import type { Run, ReadingProof } from "@/lib/api";
import { useAccount } from "./account";
import { CitationLink } from "./citation-preview";
import {
  amount,
  formula,
  explanation,
  operandRows,
  label,
  period,
  type Operand,
} from "@/lib/reading";

export type Explore = { replay?: boolean; eo?: number | string };
type Links = { run: Run; onOpen: (number: number) => void };
function OperandLink({
  op,
  text,
  ...links
}: Links & { op: Operand; text: string }) {
  return (
    <>
      <CitationLink {...links} number={op.citation}>
        {text}
      </CitationLink>
      {op.citations?.slice(1).map((n) => (
        <CitationLink {...links} key={n} number={n} />
      ))}
    </>
  );
}
export function Equation({ proof, ...links }: Links & { proof: ReadingProof }) {
  const tokens = formula(proof);
  return (
    <div className="equation">
      {tokens.length
        ? tokens.map(({ op, text }, i) =>
            op ? <OperandLink key={i} {...links} op={op} text={text} /> : text,
          )
        : "Kết quả"}{" "}
      <b>
        {tokens.length ? "= " : ""}
        {proof.display}
      </b>
    </div>
  );
}
function Figures({
  proofs,
  detail,
  ...links
}: Links & { proofs: ReadingProof[]; detail: boolean }) {
  const rows = operandRows(proofs);
  const common =
    rows[0]?.label && rows.every((o) => o.label === rows[0].label && period(o));
  return (
    <>
      <h3>Số liệu đối chiếu</h3>
      <table className="figures">
        <thead>
          <tr>
            <th>{common ? label(rows[0]) : "Chỉ tiêu và kỳ"}</th>
            <th>Giá trị</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o, i) => (
            <tr key={i}>
              <th scope="row">
                {[common ? null : label(o), period(o)]
                  .filter(Boolean)
                  .join(" · ")}
                {detail && o.role && o.role !== label(o) && (
                  <small>{o.role}</small>
                )}
              </th>
              <td>
                <OperandLink
                  {...links}
                  op={o}
                  text={[amount(o), o.unit].filter(Boolean).join(" ")}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
function CopyAnswer({
  body,
}: {
  body: React.RefObject<HTMLDivElement | null>;
}) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      onClick={async () => {
        try {
          if (!body.current) return;
          const copy = body.current.cloneNode(true) as HTMLElement;
          copy.querySelectorAll(".inspect-eo,svg").forEach((el) => el.remove());
          copy
            .querySelectorAll(".inline-cite span,.source-chip span,th,td,small")
            .forEach((el) => el.prepend(" "));
          copy
            .querySelectorAll(
              "h3,h4,p,li,tr,.equation,.calculation>strong,.source-chip",
            )
            .forEach((el) => el.append("\n"));
          const text = copy.textContent?.trim() ?? "";
          await navigator.clipboard.writeText(text);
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
export function Answer({
  index,
  explore,
  ...links
}: Links & { index: number; explore: (selection: Explore) => void }) {
  const { run } = links;
  const { detail: preference } = useAccount();
  const [choice, setMode] = useState<string>();
  const mode = choice ?? preference;
  const body = useRef<HTMLDivElement>(null);
  const reading = run.reading;
  const sections = reading?.sections || [];
  const steps = sections.flatMap((s) =>
    s.proofs.map((p) => ({ title: s.title, proof: p })),
  );
  const all = steps.map((x) => x.proof);
  const calculations = steps.filter(
    ({ proof }) => !Object.hasOwn(proof.operands, proof.expression.trim()),
  );
  const rows = operandRows(all);
  const shared =
    rows.length > 1 &&
    rows[0].label &&
    rows.every((o) => o.label === rows[0].label && o.period) &&
    sections.every((s) => s.proofs.length);
  const detail = mode === "detail";
  const hasAnswer = sections.some((s) => s.claims.length);
  const sources =
    reading?.sources.filter((s) =>
      sections.some((part) =>
        part.claims.some((c) => c.citations.includes(s.number)),
      ),
    ) || [];
  return (
    <>
      {hasAnswer && (
        <label className="answer-mode">
          <ListFilter size={15} />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            aria-label="Mức chi tiết"
          >
            <option value="short">Ngắn gọn</option>
            <option value="standard">Tiêu chuẩn</option>
            <option value="detail">Chi tiết</option>
          </select>
        </label>
      )}
      <div
        ref={body}
        data-testid={"answer-" + index}
        className="answer-text reading"
      >
        {shared && (
          <p className="indicator">
            {label(rows[0])} ·{" "}
            {[...new Set(rows.map((o) => o.period))].join(" / ")}
          </p>
        )}
        <div
          className={
            shared && sections.length === 2 ? "highlights" : "conclusions"
          }
        >
          {sections.map((s, i) => (
            <section key={i}>
              {(s.title !== "Kết quả" || sections.length > 1) &&
                !s.claims[0]?.answer.startsWith(s.title + ":") && (
                  <h4>{s.title === "Kết quả" ? "Ý " + (i + 1) : s.title}</h4>
                )}
              {s.claims.map((c, j) => (
                <p key={j}>
                  {c.citations.length ? (
                    <button
                      className="claim"
                      title="Xem bằng chứng"
                      onClick={() => links.onOpen(c.citations[0])}
                    >
                      {c.answer}
                    </button>
                  ) : (
                    c.answer
                  )}{" "}
                  {c.citations.map((n) => (
                    <CitationLink {...links} key={n} number={n} />
                  ))}
                </p>
              ))}
              {s.pending && <p className="qualification">{s.pending}</p>}
              {detail && s.claims.length > 0 && (
                <button
                  className="inspect-eo"
                  onClick={() => explore({ eo: s.id })}
                >
                  Xem bước xác minh <Network size={14} />
                </button>
              )}
            </section>
          ))}
        </div>
        {reading?.limitation && (
          <p className="qualification">{reading.limitation}</p>
        )}
        {!sections.length && !reading?.limitation && (
          <p>
            {run.state === "waiting_document"
              ? "Đã lưu câu hỏi. Kiểm tra báo cáo đính kèm trước khi tiếp tục."
              : run.state === "technical_failure"
                ? run.result?.billing_unknown
                  ? "Chưa xác định được chi phí AI. Hệ thống vẫn giữ hạn mức cho lượt này. Vui lòng chờ đối soát trước khi gửi lại."
                  : "Lượt xử lý gặp lỗi kỹ thuật. Bạn có thể kiểm tra kết nối và thử lại."
                : "Chưa có câu trả lời được xác minh."}
          </p>
        )}
        {mode !== "short" && steps.length > 0 && (
          <>
            <Figures {...links} proofs={all} detail={detail} />
            {calculations.length > 0 && <h3>Cách tính</h3>}
            {calculations.map(({ title, proof }, i) => (
              <div className="calculation" key={i}>
                <strong>{title}</strong>
                <Equation {...links} proof={proof} />
                {explanation(proof) && <p>{explanation(proof)}</p>}
                {detail && (
                  <ul>
                    {Object.values(proof.operands).map((o, j) => (
                      <li key={j}>
                        {o.role ||
                          [label(o), period(o)]
                            .filter(Boolean)
                            .join(" · ")}{" "}
                        ·{" "}
                        <OperandLink
                          op={o}
                          text={[amount(o), o.unit].filter(Boolean).join(" ")}
                          {...links}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </>
        )}
        {sources.length > 0 && (
          <>
            {mode !== "short" && !steps.length && (
              <p className="method">
                {sources.length > 1
                  ? "Các ý trên được đối chiếu với " +
                    sources.length +
                    " vị trí trong " +
                    new Set(sources.map((s) => s.name)).size +
                    " báo cáo."
                  : [
                      "Đối chiếu với " + sources[0].name,
                      sources[0].title,
                      sources[0].column,
                    ]
                      .filter(Boolean)
                      .join(" · ") + "."}
              </p>
            )}
            {detail && (
              <>
                <h3>Đường dẫn bằng chứng</h3>
                {sources.map((s) => (
                  <p className="source-path" key={s.number}>
                    <CitationLink {...links} number={s.number} />{" "}
                    {[
                      s.name,
                      "trang " + run.result?.citations[s.number - 1].page,
                      s.title,
                      s.label,
                      s.column,
                    ]
                      .filter(Boolean)
                      .join(" › ")}
                  </p>
                ))}
                {steps.length > 0 && (
                  <p className="method">
                    Kết quả chỉ áp dụng cho các chỉ tiêu, kỳ và đơn vị đã dẫn.
                    Để giải thích nguyên nhân biến động, cần đối chiếu thêm
                    thuyết minh của doanh nghiệp.
                  </p>
                )}
              </>
            )}
            <div className="citations">
              {sources.map((s) => (
                <CitationLink
                  {...links}
                  number={s.number}
                  key={s.number}
                  chip
                />
              ))}
            </div>
          </>
        )}
      </div>
      {run.result?.replay_of && (
        <p className="replay-note">Phát lại từ phản hồi đã lưu</p>
      )}
      <div className="answer-actions">
        <button className="turn-selector" onClick={() => explore({})}>
          <Network size={15} />
          Sơ đồ tác nhân
        </button>
        <button onClick={() => explore({ replay: true })}>
          <Play size={14} />
          Phát lại
        </button>
        {hasAnswer && <CopyAnswer body={body} />}
      </div>
    </>
  );
}
