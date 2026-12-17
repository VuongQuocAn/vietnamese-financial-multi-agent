"use client";
import { apiUrl } from "@/lib/documents";
import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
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
  quota: "Tài khoản OpenAI đã hết hạn mức.",
  timeout: "Dịch vụ OCR phản hồi quá chậm.",
  rate_limit: "Dịch vụ đang giới hạn số yêu cầu. Hãy thử lại sau.",
  authentication: "Không xác thực được với OpenAI. Kiểm tra khoá trên máy chủ.",
  provider_paused:
    "Đã dừng gửi yêu cầu OCR. Hãy xử lý nguyên nhân trước khi tiếp tục.",
  quality: "Dữ liệu trích xuất chưa đạt yêu cầu kiểm tra.",
  network: "Không kết nối được dịch vụ OCR.",
  invalid_output: "Kết quả OCR không đúng định dạng.",
  truncated: "Kết quả OCR bị ngắt trước khi hoàn tất.",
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
  preview,
}: {
  page: ProcessingPage;
  id: string;
  live: boolean;
  preview: boolean;
}) {
  const failed = page.state === "failed" || page.state === "uncertain";
  const done = page.state === "completed" || page.state === "cached";
  const Icon = failed ? CircleAlert : done ? CheckCircle2 : ScanLine;
  const method =
    page.method &&
    { vision: "OCR", native: "Văn bản", blank: "Trang trắng" }[page.method];
  const label =
    page.state === "completed" && method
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

type Action = "retry" | "resume" | "pause" | "cancel" | "reprocess" | "attach";

export function ProcessingPanel({
  doc,
  session,
  onChange,
}: {
  doc: Document;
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
  const problem =
    typeof job?.error === "string"
      ? notices[job.error] || job.error
      : job?.error && (notices[job.error.code] || job.error.message);
  const waitingToStart = mode === "user" && stage === "uploaded" && !job;
  const warnings = pages.filter((p) => p.warnings?.length);
  const uncertain = pages.some(pendingCharge);
  const cached = pages.filter((page) => page.state === "cached").length;
  const canContinue = !uncertain || pages.some((p) =>
    !pendingCharge(p) && !["completed", "cached"].includes(p.state),
  );
  async function run(action: Action, page?: ProcessingPage) {
    if (lock.current || mode === "guest" || (!editable && action !== "attach"))
      return;
    if (
      ["retry", "resume", "reprocess"].includes(action) &&
      !allowAction("ocr")
    )
      return;
    if (mode === "user" && page && pendingCharge(page)) return;
    if (action === "cancel" && !confirm("Huỷ xử lý báo cáo này?")) return;
    if (
      action === "reprocess" &&
      !confirm("Xử lý lại báo cáo có thể phát sinh phí OCR. Bạn muốn tiếp tục?")
    )
      return;
    if (
      page?.state === "uncertain" &&
      !confirm(
        `Chưa rõ kết quả lần gọi trước cho trang ${page.pdf_page}. Gửi lại có thể bị tính phí lần nữa. Bạn muốn tiếp tục?`,
      )
    )
      return;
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
        onChange();
      }
    } catch (e) {
      setError((e as Error).message);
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
        <div role="status">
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
        </div>
        <div className="form-actions">
          <Link className="button" href={`/evidence/${id}?pane=pdf`}>
            <BookOpen size={16} /> {ready ? "PDF và bảng" : "Xem PDF"}
          </Link>
          {ready && doc.latest_result && (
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
          {editable &&
            (waitingToStart ||
              ["paused", "failed", "partial", "interrupted"].includes(
                stage || "",
              )) &&
            canContinue && (
              <button
                className="button primary"
                disabled={sending}
                onClick={() => run("resume")}
              >
                <Play size={15} />{" "}
                {waitingToStart ? "Bắt đầu xử lý" : uncertain ? "Tiếp tục trang khác" : "Tiếp tục"}
              </button>
            )}
          {editable && (ready || stage === "cancelled") && !uncertain && (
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
        busy && (
          <p className="muted">
            {mode === "user"
              ? "Tiến độ được lưu theo trang. Nếu bị gián đoạn, hãy mở lại báo cáo trong thư viện để tiếp tục."
              : "Bạn có thể chuyển trang. FinTrace sẽ tiếp tục xử lý và cập nhật kết quả trong thư viện."}
          </p>
        )
      )}
      {mode === "user" && editable && job?.vision_pages && !ready ? (
        <p className="muted">
          {job.vision_pages} trang cần OCR trong lượt này
          {access?.ocr_max_usd_per_request
            ? ` · Giữ trước tối đa ${access.ocr_max_usd_per_request.toLocaleString("vi-VN")} USD mỗi lần gọi.`
            : "."}
        </p>
      ) : null}
      {stage === "needs_confirmation" && (
        <a className="text-link" href="#confirmation-title">
          Kiểm tra và bổ sung thông tin báo cáo
        </a>
      )}
      {problem && <p className="error-message">{problem}</p>}
      {error && <p role="alert">{error}</p>}
      {pages.length > 0 && (
        <>
          <div className="page-tally">
            <strong>
              Đã xử lý {done}/{doc.page_count} trang
              {cached > 0 && ` · ${cached} từ bản lưu`}
            </strong>
            <progress
              aria-label="Số trang đã xử lý"
              value={done}
              max={doc.page_count}
            />
            <div className="page-filters">
              <button
                aria-pressed={view === "all"}
                onClick={() => setFilter("all")}
              >
                Tất cả
              </button>
              {busy && working > 0 && (
                <button
                  aria-pressed={view === "processing"}
                  onClick={() => setFilter("processing")}
                >
                  Đang xử lý ({working})
                </button>
              )}
              {issues.length > 0 && (
                <button
                  aria-pressed={view === "issues"}
                  onClick={() => setFilter("issues")}
                >
                  Cần kiểm tra ({issues.length})
                </button>
              )}
            </div>
          </div>
          {issues.length > 0 && (
            <div className="page-issues">
              {issues.map((p) => (
                <div key={p.pdf_page}>
                  <p>
                    <strong>Trang {p.pdf_page}</strong> ·{" "}
                    {pendingCharge(p)
                      ? mode === "user"
                        ? "Chưa rõ phí OCR. Trang này đã bị khóa để tránh gửi lại. Hãy liên hệ quản trị viên."
                        : "Chưa rõ kết quả. Gửi lại có thể phát sinh phí lần nữa."
                      : p.error
                        ? notices[p.error] || p.error
                        : "Chưa trích xuất được dữ liệu."}
                  </p>
                  {editable && !busy && !(mode === "user" && pendingCharge(p)) && (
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
          <ol className="page-previews" aria-label="Các trang của báo cáo">
            {visible.map((p) => (
              <PagePreview
                key={p.pdf_page}
                page={p}
                id={id}
                live={busy}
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
                  {p.warnings?.map((code) => notices[code] || code).join(", ")}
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
