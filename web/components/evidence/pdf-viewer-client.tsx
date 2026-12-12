"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize,
} from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import type { PdfViewerProps } from "./pdf-viewer";

// Resolve the worker from the same installed PDF.js version as React-PDF.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function PdfViewerClient({
  documentId,
  embedded = false,
  page,
  onPageChange,
}: PdfViewerProps) {
  const [total, setTotal] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const current = Math.max(1, Math.min(total || 1, Math.trunc(page) || 1));
  const file = `/api/documents/${encodeURIComponent(documentId)}/file`;

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(
        Math.max(1, Math.floor(entry.contentRect.width) - (embedded ? 0 : 32)),
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [embedded]);

  useEffect(() => {
    if (!embedded && total && page !== current) onPageChange(current);
  }, [embedded, page, current, total, onPageChange]);

  useEffect(() => {
    viewport.current?.scrollTo(0, 0);
  }, [current]);

  function change(next: number) {
    onPageChange(Math.max(1, Math.min(total, next)));
  }

  return (
    <div
      ref={container}
      className={`pdf-viewer panel ${expanded ? "pdf-expanded" : ""}`}
      tabIndex={0}
      aria-label="Trình xem PDF"
      onKeyDown={(event) => {
        if ((event.target as HTMLElement).closest("input, button, a")) return;
        if (event.key === "Escape") setExpanded(false);
        if (!total) return;
        if (
          [
            "ArrowRight",
            "PageDown",
            "ArrowLeft",
            "PageUp",
            "Home",
            "End",
          ].includes(event.key)
        ) {
          event.preventDefault();
          change(
            event.key === "Home"
              ? 1
              : event.key === "End"
                ? total
                : current +
                  (["ArrowRight", "PageDown"].includes(event.key) ? 1 : -1),
          );
        }
      }}
    >
      <div className="pdf-toolbar">
        <button
          className="button"
          aria-label="Trang trước"
          title="Trang trước"
          disabled={!total || current === 1}
          onClick={() => change(current - 1)}
        >
          {embedded ? <ChevronLeft size={17} /> : "Trang trước"}
        </button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem(
              "page",
            ) as HTMLInputElement;
            change(Number(input.value) || 1);
            input.value = String(
              Math.max(1, Math.min(total, Number(input.value) || 1)),
            );
          }}
        >
          <label>
            <span>Trang </span>
            <input
              key={embedded ? page : current}
              name="page"
              aria-label="Số trang PDF"
              type="number"
              step="1"
              defaultValue={embedded ? page : current}
              disabled={!total}
            />
          </label>
          <span aria-live="polite"> / {total || "…"}</span>
        </form>
        <button
          className="button"
          aria-label="Trang sau"
          title="Trang sau"
          disabled={!total || current === total}
          onClick={() => change(current + 1)}
        >
          {embedded ? <ChevronRight size={17} /> : "Trang sau"}
        </button>
        <button
          className="button"
          aria-label="Thu nhỏ"
          disabled={zoom <= 0.5}
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
        >
          −
        </button>
        <span aria-label="Mức phóng to">{Math.round(zoom * 100)}%</span>
        <button
          className="button"
          aria-label="Phóng to"
          disabled={zoom >= 3}
          onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
        >
          +
        </button>
        <button
          className="button"
          aria-label="Vừa chiều rộng"
          title="Vừa chiều rộng"
          onClick={() => setZoom(1)}
        >
          {embedded ? <Maximize size={16} /> : "Vừa chiều rộng"}
        </button>
        {!embedded && (
          <button
            className="button"
            aria-pressed={expanded}
            onClick={() => {
              setExpanded(!expanded);
              container.current?.focus();
            }}
          >
            {expanded ? "Thu gọn" : "Mở rộng"}
          </button>
        )}
        <a
          className="text-link"
          aria-label="Mở PDF gốc"
          title="Mở PDF gốc"
          href={`${file}#page=${embedded ? page : current}`}
          target="_blank"
          rel="noreferrer"
        >
          {embedded ? <ExternalLink size={16} /> : "Mở PDF gốc"}
        </a>
      </div>
      {!embedded && (
        <p className="pdf-hint">
          Số trang PDF gốc (bắt đầu từ 1), có thể khác số trang in. Focus khung
          xem để dùng ← / →, Home / End; Esc thu gọn.
        </p>
      )}
      <div ref={viewport} className="pdf-viewport">
        <Document
          key={loadAttempt}
          file={`${file}?viewer=true`}
          suspense={false}
          onLoadSuccess={({ numPages }) => setTotal(numPages)}
          onLoadError={(error) => {
            setTotal(0);
            // A no-content response cannot contain a PDF. Retry this transient
            // failure once; subsequent failures remain visible for manual retry.
            if (
              "status" in error &&
              error.status === 204 &&
              loadAttempt === 0
            ) {
              setLoadAttempt(1);
            }
          }}
          loading={<p role="status">Đang tải PDF…</p>}
          error={
            <div>
              <p role="alert">
                Không tải được PDF. Hãy thử lại hoặc dùng liên kết “Mở PDF gốc”.
              </p>
              <button
                className="button"
                onClick={() => setLoadAttempt((n) => n + 1)}
              >
                Thử tải PDF lại
              </button>
            </div>
          }
        >
          {embedded && total > 0 && current !== page ? (
            <p role="alert">
              Trang trích dẫn {page} nằm ngoài phạm vi PDF gốc ({total} trang).
            </p>
          ) : (
            width > 0 &&
            total > 0 && (
              <Page
                key={current}
                suspense={false}
                pageNumber={current}
                width={width * zoom}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                loading={<p role="status">Đang dựng trang {current}…</p>}
                error={
                  <p role="alert">
                    Không dựng được trang PDF. Hãy dùng liên kết “Mở PDF gốc”.
                  </p>
                }
              />
            )
          )}
        </Document>
      </div>
    </div>
  );
}
