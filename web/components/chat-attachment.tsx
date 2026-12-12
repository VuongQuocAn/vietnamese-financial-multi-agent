"use client";
import { useEffect, useState } from "react";
import { FileText, X } from "lucide-react";
import { MetadataForm } from "./metadata-review";
import { api, type Document, stateLabels } from "@/lib/documents";

type Info = {
  stage?: string;
  error?: string;
  coverage?: {
    started_at?: string;
    pages?: number[];
    notes_inventory?: number[];
    notes_indexed?: number[];
    projection_issues?: Record<string, string>;
  };
};
const duration = (seconds: number) =>
  seconds < 60
    ? `${Math.round(seconds)} giây`
    : `${Math.round(seconds / 60)} phút`;
// The ordinal distinguishes identically named files. Only accepted metadata
// identifies an issuer or period. Filenames are never parsed for either.
export function attachmentName(
  filename: string,
  number: number,
  doc?: Document,
) {
  const values = doc?.metadata?.accepted ? doc.metadata.values : undefined;
  const ticker = values?.stock_ticker;
  const scope = values?.reporting_scope;
  const prefix = "Tệp " + number;
  if (
    ticker &&
    /^[A-Z0-9]{1,8}$/i.test(ticker) &&
    !/^DOC[0-9A-F]+$/i.test(ticker)
  ) {
    const label = [
      ticker,
      values.reporting_year,
      scope === "separate"
        ? "Riêng lẻ"
        : scope === "consolidated"
          ? "Hợp nhất"
          : "",
    ]
      .filter(Boolean)
      .join(" ");
    return prefix + " · " + label;
  }
  const stem = filename.replace(/\.pdf$/i, "").trim();
  if (
    stem.length > 0 &&
    stem.length <= 22 &&
    /^[\p{L}\p{M}\d _()-]+$/u.test(stem) &&
    !/(?:DOC[0-9A-F]{4,}|[0-9A-F]{12,}|T\d+R\d+(?:C\d+)?)/i.test(stem)
  )
    return prefix + " · " + stem.replaceAll("_", " ");
  return prefix + " · PDF";
}

export default function Attachment({
  id,
  number,
  onRemove,
  removeDisabled,
}: {
  id: string;
  number: number;
  onRemove: () => void;
  removeDisabled: boolean;
}) {
  const [doc, setDoc] = useState<(Document & { created_at: string }) | null>(
    null,
  );
  const [info, setInfo] = useState<Info>({});
  const [error, setError] = useState("");
  const [observedAt, setObservedAt] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const [d, a] = await Promise.all([
          api<Document & { created_at: string }>(`/documents/${id}`),
          api<Info>(`/attachments/${id}`),
        ]);
        if (!live) return;
        setObservedAt(Date.now());
        setDoc(d);
        setInfo(a);
        setError("");
        if (a.stage === "ready" || (!a.stage && d.state === "completed"))
          return;
      } catch (e) {
        if (!live) return;
        setError((e as Error).message);
      }
      if (live) timer = setTimeout(update, 1200);
    }
    void update();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, tick]);
  const job = doc?.job as
    | (NonNullable<Document["job"]> & {
        started_at?: string;
        ocr_started_at?: string;
        updated_at: string;
      })
    | null;
  const progress = job?.progress,
    ocr = progress?.extraction as
      | (NonNullable<NonNullable<typeof progress>["extraction"]> & {
          notes_done?: number;
          notes_total?: number;
        })
      | undefined,
    discovery = progress?.discovery;
  const waiting =
    doc?.state === "needs_metadata" ||
    (doc?.state === "failed" && job?.operation === "preflight");
  const done = info.stage === "ready";
  const finish =
    done || doc?.state === "failed" || doc?.state === "interrupted";
  const now =
    finish && job?.updated_at ? Date.parse(job.updated_at) : observedAt;
  const elapsed = doc
    ? Math.max(
        0,
        (now -
          Date.parse(
            job?.started_at ||
              (done && info.coverage?.started_at) ||
              doc.created_at,
          )) /
          1000,
      )
    : 0;
  const ocrSeconds = job?.ocr_started_at
    ? (now - Date.parse(job.ocr_started_at)) / 1000
    : 0;
  const eta =
    ocr &&
    ocr.completed_pages > 0 &&
    ocr.completed_pages < ocr.selected_pages &&
    ocrSeconds > 0
      ? duration(
          (ocrSeconds * (ocr.selected_pages - ocr.completed_pages)) /
            ocr.completed_pages,
        )
      : null;
  async function retry() {
    try {
      await api(`/attachments/${id}/retry`, { method: "POST" });
      setTick((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const label = doc
    ? attachmentName(doc.filename, number, doc)
    : "Đang mở tệp " + number + "…";
  return (
    <section className="chat-file" aria-label="Báo cáo cho lượt tiếp theo">
      <div className="chat-file-title">
        <FileText size={19} />
        <strong>{label}</strong>
        {doc && <span>{doc.page_count} trang PDF</span>}
        <button
          type="button"
          className="chat-secondary remove-report"
          aria-label={"Gỡ báo cáo " + label}
          disabled={removeDisabled}
          onClick={onRemove}
        >
          <X size={14} aria-hidden="true" /> Gỡ báo cáo
        </button>
      </div>
      <strong
        className="file-stage"
        data-ready={done}
        data-error={!!info.error || doc?.state === "failed"}
      >
        {done
          ? doc?.state === "partial"
            ? "Sẵn sàng hỏi đáp một phần"
            : "Sẵn sàng hỏi đáp"
          : info.stage === "indexing"
            ? "Đang dựng và mở EF-EG, chunks và chỉ mục"
            : waiting
              ? "Chờ xác nhận metadata"
              : info.error ||
                (job?.phase === "discovery"
                  ? "Đang khảo sát trang"
                  : job?.phase === "extraction"
                    ? "Đang OCR"
                    : stateLabels[doc?.state || ""] || "Đang tải")}
      </strong>
      {job?.operation === "preflight" && (
        <span>
          {" "}
          · Nhận diện metadata {job.progress.preflight?.completed_pages ?? 0}/
          {doc?.page_count} trang
        </span>
      )}
      {discovery && (
        <span>
          {" "}
          · Khảo sát {discovery.completed_pages}/{discovery.total_pages}
        </span>
      )}
      {ocr && (
        <span>
          {" "}
          · Đã OCR {ocr.completed_pages}/{ocr.selected_pages} trang được chọn
        </span>
      )}
      {!!ocr?.notes_total && (
        <span>
          {" "}
          · Đã xử lý {ocr.notes_done}/{ocr.notes_total} trang thuyết minh
        </span>
      )}
      {done && !!info.coverage?.pages?.length && (
        <details>
          <summary>Đã lập chỉ mục {info.coverage.pages.length} trang</summary>
          Trang {info.coverage.pages.join(", ")}.{" "}
          {!!info.coverage?.notes_indexed?.length && (
            <>
              Thuyết minh trong chỉ mục: {info.coverage.notes_indexed.length}/
              {info.coverage.notes_indexed.length +
                (info.coverage.notes_inventory?.length || 0)}
              .{" "}
            </>
          )}
          {!!info.coverage?.notes_inventory?.length && (
            <>
              Trang thuyết minh còn thiếu:{" "}
              {info.coverage.notes_inventory
                .map((p) =>
                  info.coverage?.projection_issues?.[p]
                    ? p + " (" + info.coverage.projection_issues[p] + ")"
                    : p,
                )
                .join(", ")}
              .
            </>
          )}
        </details>
      )}
      {doc && !done && Number.isFinite(elapsed) && (
        <small>
          Đã chạy {duration(elapsed)}
          {!finish &&
            (waiting
              ? " · Chờ xác nhận"
              : eta
                ? " · OCR còn khoảng " + eta
                : " · Đang ước tính")}
        </small>
      )}
      {waiting && doc && (
        <details open>
          <summary>Thông tin báo cáo</summary>
          <MetadataForm doc={doc} onSaved={() => setTick((n) => n + 1)} />
        </details>
      )}
      {job?.error && (
        <p role="status">
          {typeof job.error === "string"
            ? job.error
            : job.error.message + " (" + job.error.code + ")"}
        </p>
      )}
      {!!job?.page_errors?.length && (
        <details>
          <summary>Trang cần xem lại</summary>
          {job.page_errors.map((e) => (
            <p key={e.pdf_page}>
              Trang {e.pdf_page} · {e.code}
            </p>
          ))}
        </details>
      )}
      {(info.stage === "error" ||
        ["failed", "interrupted", "partial", "uploaded"].includes(
          doc?.state || "",
        )) && <button onClick={retry}>Thử lại phần lỗi</button>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
