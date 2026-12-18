"use client";

import { ReportActions } from "../report-actions";
import { WorkspaceLink as Link } from "@/components/account";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { api, canAsk, type Document } from "@/lib/documents";
import { type PdfLocation } from "@/lib/evidence";
import { PdfViewer } from "./pdf-viewer";
import { FinancialEvidence } from "./financial-evidence";
import { SourceDetails, type EvidenceSelection } from "./source-details";
import { DocumentPicker } from "./document-picker";
import { EvidenceLayout } from "./evidence-layout";
import { FileText, ScanSearch } from "lucide-react";

type InventoryPage = {
  pdf_page: number;
  form: string | null;
  classification: string;
  uncertainty: string | null;
};
const groups = [
  ["B01", "B01 — Bảng cân đối kế toán"],
  ["B02", "B02 — Kết quả hoạt động kinh doanh"],
  ["B03", "B03 — Lưu chuyển tiền tệ"],
  ["B09", "B09 — Thuyết minh"],
  ["other", "Khác / Chưa xác định"],
];

export function DocumentExplorer({ documentId }: { documentId: string }) {
  const [doc, setDoc] = useState<Document | null>(null);
  const [error, setError] = useState("");
  const [pages, setPages] = useState<InventoryPage[]>([]);
  const [inventoryMessage, setInventoryMessage] = useState(
    "Đang tải danh mục trang…",
  );
  const [inventoryRevision, setInventoryRevision] = useState<number | null>(
    null,
  );
  const [refresh, setRefresh] = useState(0);
  const [selection, setSelection] = useState<EvidenceSelection | null>(null);
  const [sourceAnchor, setSourceAnchor] = useState<{
    attempt: string;
    page: number;
    location?: PdfLocation;
  }>();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const params = useSearchParams();
  const pathname = usePathname();
  const parsed = Number(params.get("page") ?? 1);
  const page = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
  const pinned = params.get("attempt");
  const attemptId =
    pinned ??
    doc?.latest_result?.attempt_id ??
    (doc?.job?.operation === "extract" ? doc.job.id : null);
  const formOf = (row?: InventoryPage) =>
    groups.some(([key]) => key === row?.form) ? row!.form! : "other";
  const tab = formOf(pages.find((row) => row.pdf_page === page));
  const firstPage = (code: string) =>
    pages.find((row) => formOf(row) === code)?.pdf_page;
  const visibleSelection =
    selection?.attemptId === attemptId &&
    selection?.item.sources.some((s) => s.pdf_page === page)
      ? selection
      : null;
  const changePage = useCallback(
    (next: number) => {
      const query = new URLSearchParams(window.location.search);
      if (query.get("page") === String(next)) return;
      setSelection(null);
      setSourceAnchor(undefined);
      query.set("page", String(next));
      window.history.replaceState(null, "", `${pathname}?${query}`);
    },
    [pathname],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError("");
      setPages([]);
      setInventoryRevision(null);
      setInventoryMessage("Đang tải danh mục trang…");
      try {
        const value = await api<Document>(
          `/documents/${encodeURIComponent(documentId)}`,
        );
        if (cancelled) return;
        setDoc(value);
        const attempt =
          pinned ??
          value.latest_result?.attempt_id ??
          (value.job?.operation === "extract" ? value.job.id : null);
        if (!attempt) {
          setInventoryMessage(
            "Chưa có danh mục trích xuất. Bạn vẫn có thể xem mọi trang PDF.",
          );
          return;
        }
        try {
          const inventory = await api<{
            pages: InventoryPage[];
            metadata_revision: number;
          }>(
            `/documents/${encodeURIComponent(documentId)}/inventory?attempt_id=${encodeURIComponent(attempt)}`,
          );
          if (cancelled) return;
          setPages(inventory.pages);
          setInventoryRevision(inventory.metadata_revision);
          setInventoryMessage(
            inventory.pages.length
              ? ""
              : "Chưa có trang được phân loại. Điều hướng PDF thủ công vẫn hoạt động.",
          );
        } catch {
          if (!cancelled)
            setInventoryMessage(
              "Danh mục trang chưa sẵn sàng hoặc tải lỗi. Bạn vẫn có thể xem PDF và tải lại dữ liệu.",
            );
        }
      } catch {
        if (!cancelled)
          setError(
            "Không thể mở tài liệu. Nguồn có thể đã bị xóa hoặc kết nối bị gián đoạn.",
          );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [documentId, refresh, pinned]);

  return (
    <div className="page explorer-page">
      <div className="page-heading">
        <p className="eyebrow">Tài liệu gốc &amp; bằng chứng</p>
        <h1>Khám phá dữ liệu</h1>
        <p className="page-description">
          Đọc báo cáo và khám phá bằng chứng tài chính trong cùng một không
          gian.
        </p>
      </div>
      <DocumentPicker
        selectedLabel={
          doc
            ? `${doc.metadata.values.company_name ?? doc.filename} · ${doc.metadata.values.reporting_year ?? "Chưa xác định năm"}`
            : "Đang tải tài liệu…"
        }
      />
      <div className="explorer-document-actions">
        {params.get("session") && (
          <Link
            className="button"
            href={`/chat?session=${params.get("session")}&run=${params.get("run")}`}
          >
            Quay lại lượt hỏi
          </Link>
        )}
        {attemptId &&
          doc &&
          ((pinned && pinned !== doc.latest_result?.attempt_id) ||
            canAsk(doc)) && (
            <ReportActions
              id={documentId}
              scope={doc.scope}
              attempt={attemptId}
              turn={
                params.get("session") && params.get("run")
                  ? {
                      session: params.get("session")!,
                      run: params.get("run")!,
                      citation: params.get("citation") || "0",
                    }
                  : undefined
              }
            />
          )}
        {doc && ["failed", "partial"].includes(doc.state) && (
          <span role="status">
            {doc.state === "failed"
              ? "Trích xuất chưa có bằng chứng đủ điều kiện hỏi đáp."
              : "Báo cáo có kết quả trích xuất một phần."}
          </span>
        )}
        <Link
          className="text-link"
          href={`/documents/${encodeURIComponent(documentId)}`}
        >
          Thông tin tài liệu
        </Link>
        <button
          className="button secondary"
          onClick={() => setRefresh((r) => r + 1)}
        >
          Tải lại dữ liệu
        </button>
      </div>
      {error && (
        <p role="alert" className="notice error-message">
          {error}
        </p>
      )}
      {doc &&
        ["partial", "failed", "interrupted", "queued", "processing"].includes(
          doc.state,
        ) && (
          <p role="status" className="notice">
            Trạng thái: {doc.state}. Hiển thị snapshot đã lưu nếu có; kết quả có
            thể chưa đầy đủ. Tải lại thủ công để cập nhật.
          </p>
        )}
      <EvidenceLayout
        pdf={
          <section className="panel pdf-source-panel">
            <div className="panel-toolbar">
              <FileText size={17} />
              <h2>Tài liệu PDF gốc</h2>
              <span className="muted document-filename">{doc?.filename}</span>
            </div>
            <PdfViewer
              documentId={documentId}
              page={page}
              location={
                visibleSelection?.item.sources.find((s) => s.pdf_page === page)
                  ?.location ??
                (sourceAnchor?.page === page &&
                sourceAnchor.attempt === attemptId
                  ? sourceAnchor.location
                  : undefined)
              }
              onPageChange={changePage}
            />
          </section>
        }
      >
        <section
          className="panel evidence-panel evidence-content"
          aria-labelledby="financial-panel-title"
        >
          <div className="panel-toolbar">
            <ScanSearch size={17} />
            <h2 id="financial-panel-title">Bằng chứng tài chính</h2>
          </div>
          <div
            className="statement-tabs"
            role="tablist"
            aria-label="Loại báo cáo"
          >
            {groups.map(([code, label], index) => (
              <button
                key={code}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                role="tab"
                id={`tab-${code}`}
                aria-controls="financial-panel"
                aria-selected={tab === code}
                tabIndex={tab === code ? 0 : -1}
                disabled={firstPage(code) === undefined}
                onClick={() => changePage(firstPage(code) ?? page)}
                onKeyDown={(event) => {
                  let next = index;
                  if (event.key === "ArrowRight")
                    next = (index + 1) % groups.length;
                  else if (event.key === "ArrowLeft")
                    next = (index + groups.length - 1) % groups.length;
                  else if (event.key === "Home") next = 0;
                  else if (event.key === "End") next = groups.length - 1;
                  else return;
                  event.preventDefault();
                  const direction =
                    event.key === "ArrowLeft" || event.key === "End" ? -1 : 1;
                  while (firstPage(groups[next][0]) === undefined)
                    next = (next + direction + groups.length) % groups.length;
                  changePage(firstPage(groups[next][0])!);
                  tabs.current[next]?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            id="financial-panel"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
          >
            <div className="statement-heading">
              <h3>
                Trang {page} · {groups.find(([code]) => code === tab)?.[1]}
              </h3>
            </div>
            {attemptId && doc ? (
              <FinancialEvidence
                key={`${documentId}:${attemptId}:${page}:${refresh}`}
                documentId={documentId}
                attemptId={attemptId}
                page={page}
                onOpenPage={(location) => {
                  setSelection(null);
                  setSourceAnchor({ attempt: attemptId, page, location });
                  document.querySelector<HTMLElement>(".pdf-viewer")?.focus();
                }}
                metadataRevision={doc.metadata_revision}
                selection={visibleSelection}
                onSelect={(next) => {
                  setSourceAnchor(undefined);
                  setSelection(next);
                }}
              />
            ) : (
              <p>Chưa có dữ liệu tài chính được trích xuất. PDF vẫn mở được.</p>
            )}
            <details className="explorer-inventory">
              <summary>Danh mục trang nguồn</summary>
              <aside className="inventory-panel" aria-label="Danh mục trang">
                <h2>Điều hướng theo biểu</h2>
                {inventoryMessage && <p role="status">{inventoryMessage}</p>}
                {inventoryRevision !== null &&
                  inventoryRevision !== doc?.metadata_revision && (
                    <p className="notice">
                      Metadata phiên cũ — danh mục thuộc revision{" "}
                      {inventoryRevision}.
                    </p>
                  )}
                {groups
                  .filter(([code]) => code !== "graph")
                  .map(([code, label]) => (
                    <section key={code}>
                      <h3>{label}</h3>
                      <div className="inventory-pages">
                        {pages
                          .filter((p) => formOf(p) === code)
                          .map((p) => (
                            <button
                              key={p.pdf_page}
                              className="button"
                              aria-current={
                                page === p.pdf_page ? "page" : undefined
                              }
                              onClick={() => changePage(p.pdf_page)}
                            >
                              Trang {p.pdf_page}
                            </button>
                          ))}
                      </div>
                    </section>
                  ))}
                <p className="muted">
                  Số trang trong danh mục là số trang vật lý của PDF.
                </p>
              </aside>
            </details>
          </div>
          <SourceDetails
            selection={visibleSelection}
            page={page}
            onPageChange={changePage}
            metadataRevision={doc?.metadata_revision}
          />
        </section>
      </EvidenceLayout>
    </div>
  );
}
