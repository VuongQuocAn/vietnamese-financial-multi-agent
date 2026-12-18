"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, X } from "lucide-react";
import { useAccount } from "./account";
import { MetadataForm } from "./metadata-review";
import {
  active,
  api,
  canAsk,
  canEditDocument,
  coverageMessage,
  type Coverage,
  pageProgress,
  processingLabel,
  type Document,
  stateLabels,
} from "@/lib/documents";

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
  coverage,
  onRemove,
  readOnly,
  removeDisabled,
  session,
  onStatus,
}: {
  id: string;
  number: number;
  coverage?: Coverage;
  onRemove: () => void;
  readOnly?: boolean;
  removeDisabled: boolean;
  session: string;
  onStatus: (id: string, message: string) => void;
}) {
  const [doc, setDoc] = useState<(Document & { created_at: string }) | null>(
    null,
  );
  const { mode, allowAction } = useAccount();
  const editable = !readOnly && canEditDocument(mode, doc);
  const [info, setInfo] = useState<Info>({});
  const [error, setError] = useState("");
  const [observedAt, setObservedAt] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const [d, a] = await Promise.all([
          api<Document & { created_at: string }>(`/documents/${id}`),
          api<Info>(`/attachments/${id}`),
        ]);
        if (!live) return;
        failures = 0;
        setObservedAt(Date.now());
        setDoc(d);
        setInfo(a);
        setError("");
        if (d.stage) {
          const { done } = pageProgress(d.pages);
          const label = processingLabel({ ...d, coverage: coverage ?? d.coverage });
          onStatus(
            id,
            d.stage === "processing" && d.pages?.length
              ? label + " " + done + "/" + d.page_count
              : label,
          );
          // Paused and interrupted jobs require a user decision, not a keepalive.
          if (!active(d)) return;
        } else if (
          a.stage === "ready" ||
          (!a.stage && d.state === "completed")
        ) {
          return;
        }
      } catch (e) {
        if (!live) return;
        setError((e as Error).message);
        if (++failures >= 5) return;
      }
      if (live) timer = setTimeout(update, 1200 * 2 ** failures);
    }
    void update();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, tick, onStatus, coverage]);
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
  const waiting = doc?.stage
    ? doc.stage === "needs_confirmation"
    : doc?.state === "needs_metadata" ||
      (doc?.state === "failed" && job?.operation === "preflight");
  const done = doc?.stage ? canAsk(doc) : info.stage === "ready";
  const tally = pageProgress(doc?.pages);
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
    if (!allowAction("ocr")) return;
    try {
      await api(`/attachments/${id}/retry`, { method: "POST" });
      setTick((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function openGraph(attempt: string) {
    try {
      const { url } = await api<{ url: string }>(
        `/reports/${id}/${attempt}/graph`,
        { method: "POST" },
      );
      window.location.assign(url);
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
        {!readOnly && (
          <button
            type="button"
            className="chat-secondary remove-report"
            aria-label={"Gỡ báo cáo " + label}
            disabled={removeDisabled}
            onClick={onRemove}
          >
            <X size={14} aria-hidden="true" /> Gỡ báo cáo
          </button>
        )}
      </div>
      <strong
        className="file-stage"
        data-ready={done}
        data-error={!!info.error || doc?.state === "failed"}
      >
        {doc?.stage
          ? processingLabel({ ...doc, coverage: coverage ?? doc.coverage })
          : done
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
      {doc?.stage && (
        <>
          {doc.pages?.length && !done ? (
            <span>
              {" "}
              · {tally.done}/{doc.page_count} trang
              {tally.working > 1
                ? " · " + tally.working + " trang song song"
                : ""}
            </span>
          ) : null}
          {done && (coverage ?? doc.coverage)?.partial && (
            <p className="coverage-warning">
              {coverageMessage(coverage ?? doc.coverage)}
            </p>
          )}
          <div className="chat-document-actions">
            <Link
              href={
                "/documents/" +
                id +
                (readOnly ? "" : "?session=" + encodeURIComponent(session))
              }
            >
              {done ? "Chi tiết báo cáo" : "Xem tiến độ và xử lý lỗi"}
            </Link>
            <Link href={`/evidence/${id}?pane=pdf`}>Xem PDF</Link>
            {done && doc.latest_result && (
              <button
                type="button"
                onClick={() => openGraph(doc.latest_result!.attempt_id)}
              >
                Khám phá EF-EG
              </button>
            )}
          </div>
        </>
      )}
      {!doc?.stage && job?.operation === "preflight" && (
        <span>
          {" "}
          · Nhận diện metadata {job.progress.preflight?.completed_pages ?? 0}/
          {doc?.page_count} trang
        </span>
      )}
      {!doc?.stage && discovery && (
        <span>
          {" "}
          · Khảo sát {discovery.completed_pages}/{discovery.total_pages}
        </span>
      )}
      {!doc?.stage && ocr && (
        <span>
          {" "}
          · Đã OCR {ocr.completed_pages}/{ocr.selected_pages} trang được chọn
        </span>
      )}
      {!doc?.stage && !!ocr?.notes_total && (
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
      {doc && !doc.stage && !done && Number.isFinite(elapsed) && (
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
      {editable && waiting && doc && (
        <details open>
          <summary>Thông tin báo cáo</summary>
          <MetadataForm doc={doc} onSaved={() => setTick((n) => n + 1)} />
        </details>
      )}
      {!doc?.stage && job?.error && (
        <p role="status">
          {typeof job.error === "string"
            ? job.error
            : job.error.message + " (" + job.error.code + ")"}
        </p>
      )}
      {!doc?.stage && !!job?.page_errors?.length && (
        <details>
          <summary>Trang cần xem lại</summary>
          {job.page_errors.map((e) => (
            <p key={e.pdf_page}>
              Trang {e.pdf_page} · {e.code}
            </p>
          ))}
        </details>
      )}
      {editable &&
        !doc?.stage &&
        (info.stage === "error" ||
          ["failed", "interrupted", "partial", "uploaded"].includes(
            doc?.state || "",
          )) && <button onClick={retry}>Thử lại phần lỗi</button>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => setTick((n) => n + 1)}>
            Tải lại trạng thái
          </button>
        </p>
      )}
    </section>
  );
}
