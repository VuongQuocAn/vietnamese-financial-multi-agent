"use client";
import { apiUrl } from "@/lib/documents";
import { type ReactNode, useRef, useState } from "react";
import { WorkspaceLink as Link } from "@/components/account";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2, ChevronDown, ChevronUp,
  CircleAlert,
  FileText,
  Pause,
  Play,
  RotateCw,
  ScanLine,
  X,
  Paperclip,
} from "lucide-react";
import {
  active,
  api,
  canAsk,
  canRetryPage,
  coverageMessage,
  pageProgress,
  pendingCharge,
  processingLabel,
  workingPage,
  type Document,
  type ProcessingPage,
} from "@/lib/documents";
import { canEditDocument } from "@/lib/documents";
import { useAccount } from "./account";
import { ReportActions } from "./report-actions";

const pageLabels: Record<string, string> = {
  pending: "Chờ xử lý",
  rendering: "Đang dựng",
  extracting: "Đang đọc",
  validating: "Đang kiểm tra",
  retry: "Chờ thử lại",
  completed: "Đã xong",
  cached: "Dùng lại bản lưu",
  failed: "Có lỗi",
  uncertain: "Chưa rõ kết quả",
};

const notices: Record<string, string> = {
  permission: "Tài khoản chưa có quyền OCR. Kiểm tra quyền sử dụng AI.",
  billing_unknown: "Chưa xác định được phí. Cần đối soát trước khi thử lại.",
  ai_disabled: "OCR có phí đang tắt. Bạn vẫn có thể dùng PDF có lớp văn bản.",
  ocr_limit:
    "Chưa thể xử lý thêm trang. Hãy kiểm tra hạn mức OCR, ngân sách và tác vụ đang chạy.",
  usage_unavailable: "Chưa đồng bộ được hạn mức OCR. Hãy thử lại sau.",
  unknown_cost:
    "Chưa xác định được phí OCR. Hãy đối soát các trang bị gián đoạn.",
  missing_key:
    "Máy chủ chưa cấu hình khóa API. Hãy liên hệ quản trị viên.",
  configuration: "Kiểm tra cấu hình OCR trên máy chủ rồi tiếp tục.",
  budget: "Không đủ ngân sách cho lượt OCR tiếp theo.",
  quota: "Đã hết hạn mức. Kiểm tra số trang OCR còn lại trước khi tiếp tục.",
  timeout: "Dịch vụ OCR phản hồi quá chậm.",
  rate_limit: "Dịch vụ đang giới hạn số yêu cầu. Hãy thử lại sau.",
  authentication: "Không xác thực được với OpenAI. Kiểm tra khoá trên máy chủ.",
  provider_paused:
    "Đã dừng gửi yêu cầu OCR. Hãy xử lý nguyên nhân trước khi tiếp tục.",
  quality: "Chưa xác minh được dữ liệu OCR. Hãy đối chiếu với PDF gốc.",
  uncertain_block: "Có vùng nhận diện chưa chắc chắn. Hãy đối chiếu với PDF gốc.",
  invalid_json: "Kết quả nhận diện bị lỗi định dạng, chưa thể đọc dữ liệu.",
  schema: "Kết quả nhận diện không đúng cấu trúc cần để kiểm tra.",
  missing_statement_table: "Chưa nhận diện được bảng số liệu của báo cáo.",
  table_structure: "Chưa xác định được cấu trúc hàng và cột của bảng.",
  incomplete_content: "Nội dung nhận diện chưa đầy đủ.",
  strategies_exhausted: "Không còn phương án OCR tự động phù hợp.",
  incomplete_pages: "Còn trang chưa xử lý xong.",
  invalid_state: "Trạng thái tài liệu đã thay đổi. Hãy tải lại trang.",
  network: "Không kết nối được dịch vụ OCR.",
  invalid_output: "Kết quả OCR không đúng định dạng.",
  truncated: "Nội dung nhận diện bị ngắt trước khi đọc hết trang.",
  cache_invalid: "Bản lưu trang bị hỏng. Kiểm tra trước khi thử lại trang này.",
  cache_missing: "Không tìm thấy bản lưu của trang đã xử lý.",
  interrupted_request: "Yêu cầu bị gián đoạn. Gửi lại có thể phát sinh phí.",
  conflicting_sign: "Hai lần đọc khác dấu. Cần đối chiếu số trên PDF.",
  conflicting_cells: "Hai lần đọc cho kết quả khác nhau. Cần đối chiếu bảng.",
  spaced_sign: "Dấu tách rời khỏi số, cần kiểm tra trên PDF.",
  form_conflict: "Chưa xác định chắc chắn loại biểu mẫu.",
  mixed_script: "Có ký tự khác hệ chữ, cần đối chiếu cách nhận dạng",
  missing_unit: "Chưa xác định đơn vị",
  table_continuation: "Bảng nối tiếp",
  repeated_row: "Dòng có thể bị lặp",
  period_conflict: "Kỳ báo cáo không nhất quán",
  malformed_number: "Cần kiểm tra cách ghi số",
  ambiguous_number: "Cách ghi số chưa rõ",
};

function PagePreview({
  page,
  id,
  live,
  preview, paused,
}: {
  page: ProcessingPage;
  id: string;
  live: boolean;
  preview: boolean; paused: boolean;
}) {
  const failed = page.state === "failed" || page.state === "uncertain";
  const done = page.state === "completed" || page.state === "cached";
  const Icon = failed ? CircleAlert : done ? CheckCircle2 : ScanLine;
  const method =
    page.method &&
    { vision: "OCR Vision", native: "Văn bản PDF", blank: "Trang trắng" }[page.method];
  const label =
    paused && !done && !failed ? "Đã tạm dừng" : live && workingPage(page) && !!page.attempts?.length ? "Đang phục hồi" : page.state === "completed" && method
      ? method
      : pageLabels[page.state] || page.state;
  return (
    <li data-state={page.state} data-live={live && workingPage(page)}>
      <Link
        prefetch={false}
        href={`/evidence/${id}?page=${page.pdf_page}&pane=pdf`}
        title={`Xem trang ${page.pdf_page} · ${pageLabels[page.state] || label}`}
      >
        <div className="page-thumbnail">
          <FileText size={22} aria-hidden />
          {preview && (
            <Image
              unoptimized
              alt=""
              src={apiUrl(`/documents/${id}/pages/${page.pdf_page}/thumbnail`)}
              width={100}
              height={140}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
            />
          )}
        </div>
        <strong>Trang {page.pdf_page}</strong>
        <span>
          <Icon aria-hidden size={13} />
          {label}
        </span>
      </Link>
    </li>
  );
}

type Action = "retry" | "resume" | "partial" | "pause" | "cancel" | "reprocess" | "attach";

function issueMessage(page: ProcessingPage) {
  const code = page.error === "strategies_exhausted" ? page.attempts?.at(-1)?.error : page.error;
  const reason = code && notices[code];
  if (page.error === "cache_missing") return notices.cache_missing;
  if (pendingCharge(page)) {
    const cause = page.error === "network" || page.error === "timeout" ? reason + " " : "";
    return cause + "Chưa rõ phí OCR. Đã khóa thử lại, cần quản trị viên đối soát.";
  }
  return reason || "Chưa xác định được nguyên nhân. Hãy kiểm tra PDF gốc.";
}

function costNotice(count: number, price?: number) {
  if (!price) return "Mỗi lần gọi OCR có thể phát sinh thêm phí.";
  const usd = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 6 }) + " USD";
  const estimate = count > 1 ? ` Nếu gọi một lần mỗi trang, dự kiến giữ ${usd(count * price)}.` : "";
  return `Giữ trước tối đa ${usd(price)} mỗi lần gọi.${estimate} Một trang có thể cần nhiều lần gọi.`;
}

export function ProcessingPanel({
  doc,
  session,
  onChange, inline,
}: {
  doc: Document;
  inline?: ReactNode;
  session?: string;
  onChange: () => void;
}) {
  const { mode, allowAction, access } = useAccount();
  const editable = canEditDocument(mode, doc);
  const { id, pages = [], stage, job } = doc;
  const busy = active(doc);
  const stopping = busy && job?.stop_requested;
  const ready = canAsk(doc);
  const { done, working, issues } = pageProgress(pages);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const router = useRouter();
  const [panel, expand] = useState<{key:string; open:boolean}>();
  const panelKey = busy ? "active" : stage ?? "";
  const expanded = panel?.key === panelKey ? panel.open : undefined;
  const details = !inline || (expanded ?? (["partial","failed","paused","interrupted"].includes(stage || "") || !!doc.coverage?.partial));
  const [offset,setOffset]=useState(0);
  const [filter, setFilter] = useState("all");
  const view =
    filter === "processing" && busy && working
      ? filter
      : filter === "issues" && issues.length
        ? filter
        : "all";
  const visible =
    view === "processing"
      ? pages.filter(workingPage)
      : view === "issues"
        ? issues
        : pages;
  const start = offset >= visible.length ? 0 : offset;
  const code = typeof job?.error === "string" ? job.error : job?.error?.code;
  const problem = code && code !== "incomplete_pages" && (
    notices[code] || "Chưa hoàn tất xử lý. Hãy kiểm tra tiến độ và các trang bên dưới."
  );
  const waitingToStart = mode === "user" && stage === "uploaded" && !job;
  const warnings = pages.filter((p) => p.warnings?.length);
  const uncertain = pages.some(pendingCharge);
  const cached = pages.filter((page) => page.state === "cached").length;
  const partialReady = ready && doc.coverage?.partial;
  const canUsePartial = editable && done > 0 && done < doc.page_count &&
    ["partial", "failed", "paused", "cancelled"].includes(stage || "");
  const remaining = pages.filter((p) =>
    p.state === "failed"
      ? canRetryPage(p) && p.error !== "cache_invalid"
      : !["completed", "cached"].includes(p.state) && !pendingCharge(p) && !p.exhausted,
  );
  const canContinue = editable && (waitingToStart || (
    (partialReady || ["paused", "failed", "partial", "interrupted"].includes(stage || "")) &&
    (remaining.length > 0 || done === doc.page_count || !pages.length)
  ));
  const recovery = canContinue && remaining.length > 0 && (issues.length > 0 || partialReady);
  const price = access?.ocr_max_usd_per_request;
  async function run(action: Action, page?: ProcessingPage) {
    if (lock.current || mode === "guest" || (!editable && action !== "attach"))
      return;
    if (
      ["retry", "resume", "reprocess"].includes(action) &&
      !allowAction("ocr")
    )
      return;
    if (page && !canRetryPage(page)) return;
    if (action === "cancel" && !confirm("Huỷ xử lý báo cáo này?")) return;
    if (
      action === "reprocess" &&
      !confirm("Xử lý lại báo cáo có thể phát sinh phí OCR. Bạn muốn tiếp tục?")
    )
      return;
    if ((action === "resume" && recovery) || action === "retry") {
      const target = page ? `trang ${page.pdf_page}` : `${remaining.length} trang còn lại`;
      const fee = costNotice(page ? 1 : remaining.length, price);
      if (!confirm(`Thử phục hồi ${target}? ${fee} Bạn đồng ý với chi phí OCR phát sinh?`)) return;
    }
    lock.current = true;
    setSending(true);
    setError("");
    try {
      if (action === "attach" && session) {
        await api(`/sessions/${encodeURIComponent(session)}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify([id]),
        });
        router.push("/chat?session=" + encodeURIComponent(session));
      } else {
        const query = page ? "?pdf_page=" + page.pdf_page : "";
        await api(`/documents/${id}/processing/${action}${query}`, {
          method: "POST",
        });
        setFilter("all");
      setOffset(0);
        onChange();
      }
    } catch(e) {
      setError(e instanceof Error ? e.message : "Chưa xác nhận được yêu cầu. Hãy tải lại để kiểm tra trạng thái trước khi thử lại.");
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  return (
    <section
      className="panel metadata-section processing-panel"
      aria-label="Tiến độ xử lý tài liệu"
    >
      <div className="progress-head">
        {!inline && <div role="status">
          <h2 data-ready={ready}>
            {ready && <CheckCircle2 size={21} aria-hidden />}
            {stopping
              ? stopping === "pause"
                ? "Đang tạm dừng"
                : "Đang huỷ xử lý"
              : processingLabel(doc)}
          </h2>
          <p className="muted">
            {doc.metadata.accepted &&
              [
                doc.metadata.values.company_name,
                doc.metadata.values.reporting_year,
              ]
                .filter(Boolean)
                .join(" · ")}
          </p>
        </div>}
        <div className="form-actions">
          {inline && !!pages.length && <button className="button" aria-expanded={details} onClick={()=>expand({key:panelKey,open:!details})}>
            {details ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
            {details ? "Thu gọn" : "Xem chi tiết"}
          </button>}
          {inline}
          <Link prefetch={false} className="button" href={`/evidence/${id}?pane=pdf`}>
            <BookOpen size={16} /> {ready ? "PDF và bảng" : "Xem PDF"}
          </Link>
          {!inline && ready && doc.latest_result && (
            <ReportActions
              scope={doc.scope}
              id={id}
              attempt={doc.latest_result.attempt_id}
            />
          )}
          {mode !== "guest" && session && (ready || busy) && (
            <button
              className="button primary"
              disabled={sending}
              onClick={() => run("attach")}
            >
              <Paperclip size={16} /> Đính kèm vào hội thoại
            </button>
          )}
          {editable && busy && stage !== "indexing" && (
            <button
              className="button"
              disabled={sending || !!stopping}
              onClick={() => run("pause")}
            >
              <Pause size={15} /> Tạm dừng
            </button>
          )}
          {editable && (busy || stage === "paused") && stage !== "indexing" && (
            <button
              className="button"
              disabled={sending || !!stopping}
              onClick={() => run("cancel")}
            >
              <X size={15} /> Huỷ xử lý
            </button>
          )}
          {canContinue && !recovery && (
            <button
              className="button primary"
              disabled={sending}
              onClick={() => run("resume")}
            >
              <Play size={15} /> {waitingToStart ? "Bắt đầu xử lý" : "Tiếp tục"}
            </button>
          )}
          {editable && (!inline || stage === "cancelled") && (ready || stage === "cancelled") && !uncertain && !partialReady && !issues.length && (
            <button
              className="button"
              disabled={sending}
              onClick={() => run("reprocess")}
            >
              <RotateCw size={15} /> Xử lý lại
            </button>
          )}
        </div>
      </div>
      {stopping ? (
        <p className="muted">Đang chờ các yêu cầu đã gửi kết thúc.</p>
      ) : (
        busy && !inline && (
          <p className="muted">
            {mode === "user"
              ? "Tiến độ được lưu theo trang. Nếu bị gián đoạn, hãy mở lại báo cáo trong thư viện để tiếp tục."
              : "Bạn có thể chuyển trang. FinTrace sẽ tiếp tục xử lý và cập nhật kết quả trong thư viện."}
          </p>
        )
      )}
      {details && mode === "user" && editable && job?.vision_pages && busy ? (
        <p className="muted">
          {job.vision_pages} trang cần OCR trong lượt này
          {access?.ocr_max_usd_per_request
            ? ` · Giữ trước tối đa ${access.ocr_max_usd_per_request.toLocaleString("vi-VN")} USD mỗi lần gọi.`
            : "."}
        </p>
      ) : null}
      {!inline && stage === "needs_confirmation" && (
        <a className="text-link" href="#confirmation-title">
          Kiểm tra và bổ sung thông tin báo cáo
        </a>
      )}
      {problem && <p className="error-message">{problem}</p>}
      {error && <p role="alert">{error}</p>}
      {partialReady && (
        <p className="coverage-warning" aria-live="polite">{coverageMessage(doc.coverage)}</p>
      )}
      {details && pages.length > 0 && (
        <>
          <div className="page-tally">
            {(!inline || ready && !partialReady) && <>
            <strong>
              Đã xử lý {done}/{doc.page_count} trang
              {" · "}{(done / doc.page_count).toLocaleString("vi-VN", { style: "percent", maximumFractionDigits: 1 })}
            </strong>
            <progress
              aria-label="Số trang đã xử lý"
              value={done}
              max={doc.page_count}
            />
            </>}
            <div className="page-filters">
              <button
                aria-pressed={view === "all"}
                onClick={() => {setFilter("all");setOffset(0)}}
              >
                Tất cả
              </button>
              {busy && working > 0 && (
                <button
                  aria-pressed={view === "processing"}
                  onClick={() => {setFilter("processing");setOffset(0)}}
                >
                  Đang xử lý ({working})
                </button>
              )}
              {issues.length > 0 && (
                <button
                  aria-pressed={view === "issues"}
                  onClick={() => {setFilter("issues");setOffset(0)}}
                >
                  Cần kiểm tra ({issues.length})
                </button>
              )}
            </div>
          </div>
          {(canUsePartial || recovery) && (
            <div className="recovery-options">
              {canUsePartial && (
                <div>
                  <p>
                    Chỉ lập chỉ mục cho {done} trang đã xác minh, không gọi OCR.
                    Câu trả lời có thể thiếu thông tin từ {doc.page_count - done} trang còn lại.
                  </p>
                  <button className="button primary" disabled={sending} onClick={() => run("partial")}>
                    <CheckCircle2 size={16} aria-hidden /> Dùng {done} trang đã xử lý
                  </button>
                </div>
              )}
              {recovery && (
                <div>
                  <p>
                    {done > 0 && `Dùng lại ${done} trang nếu bản lưu hợp lệ. `}
                    {remaining.length} trang có thể cần OCR. {costNotice(remaining.length, price)}
                  </p>
                  <button className="button" disabled={sending} onClick={() => run("resume")}>
                    <RotateCw size={15} aria-hidden /> Phục hồi tự động ({remaining.length})
                  </button>
                </div>
              )}
            </div>
          )}
          {cached > 0 && (
            <p className="muted">Đã dùng bản lưu cho {cached} trang, không tính phí OCR.</p>
          )}
          {issues.length > 0 && (
            <div className="page-issues">
              {issues.map((p) => (
                <div key={p.pdf_page}>
                  <p>
                    <Link
                      className="text-link"
                      prefetch={false}
                      href={`/evidence/${id}?page=${p.pdf_page}&pane=pdf`}
                    >
                      <FileText size={15} aria-hidden /> Xem trang {p.pdf_page}
                    </Link>{" "}
                    · {issueMessage(p)}
                    {!!p.attempts?.length && ` Đã thử ${p.attempts.length} lần.`}
                    {(p.exhausted || p.error === "strategies_exhausted") &&
                      !pendingCharge(p) && " Đã hết cách phục hồi tự động."}
                  </p>
                  {editable && !busy && canRetryPage(p) && (
                    <button
                      className="button"
                      disabled={sending}
                      onClick={() => run("retry", p)}
                    >
                      <RotateCw size={15} /> Thử lại trang {p.pdf_page}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {visible.length>8 && (
            <div className="page-filters" role="group" aria-label="Chuyển nhóm trang">
              <button disabled={!start} onClick={()=>setOffset(start-8)}>Nhóm trước</button>
              <span role="status">{start+1}–{Math.min(visible.length,start+8)} / {visible.length}</span>
              <button disabled={start+8>=visible.length} onClick={()=>setOffset(start+8)}>Nhóm sau</button>
            </div>
          )}
          <ol key={view+start} className="page-previews" aria-label="Các trang của báo cáo">
            {visible.slice(start,start+8).map((p) => (
              <PagePreview
                key={p.pdf_page}
                page={p}
                id={id}
                live={busy}
                paused={stage==="paused"}
                preview={editable}
              />
            ))}
          </ol>
          {warnings.length > 0 && (
            <details className="page-warnings">
              <summary>
                Cần đối chiếu {warnings.length} trang với bản gốc
              </summary>
              {warnings.map((p) => (
                <p key={p.pdf_page}>
                  <Link
                    className="text-link"
                    prefetch={false}
                    href={`/evidence/${id}?page=${p.pdf_page}&pane=pdf`}
                  >
                    Trang {p.pdf_page}
                  </Link>{" "}
                  ·{" "}
                  {p.warnings?.map((code) => notices[code] || "Đối chiếu dữ liệu OCR").join(", ")}
                </p>
              ))}
            </details>
          )}
          <p className="muted">
            Chọn một trang để xem bản gốc. Hãy đối chiếu số liệu trích xuất với
            PDF trước khi sử dụng.
          </p>
        </>
      )}
    </section>
  );
}
