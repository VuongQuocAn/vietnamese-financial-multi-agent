"use client";

import { apiUrl } from "@/lib/documents";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize,
} from "lucide-react";
import { Page, pdfjs } from "react-pdf";
import { pdfHighlight, locationLabels } from "@/lib/evidence";
import type { PdfViewerProps } from "./pdf-viewer";

// Resolve the worker from the same installed PDF.js version as React-PDF.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

// Only one idle document survives navigation. A task owns its worker and PDF
// buffers; destroy it on eviction. Unfinished stale fetches get no idle cache.
type Task = ReturnType<typeof pdfjs.getDocument>;
type Pdf = Awaited<Task["promise"]>;
type Handle = { task: Task; url: string; loaded: boolean; expiry?: number };
let idle: Handle | undefined;

function dispose(handle: Handle) {
  window.clearTimeout(handle.expiry);
  if (idle === handle) idle = undefined;
  void handle.task.destroy().catch(() => {});
}
function acquire(url: string): Handle {
  if (idle?.url === url) {
    const hit = idle;
    idle = undefined;
    window.clearTimeout(hit.expiry);
    return hit;
  }
  // On local scans, PDF.js fetched the full response plus overlapping
  // ranges. Chromium also received 204 for the first range at offset zero.
  // Keep the normal streaming reader, without concurrent range fetches.
  const task = pdfjs.getDocument({ url, disableRange: true });
  return { url, task, loaded: false };
}
function release(handle: Handle) {
  if (handle.task.destroyed) return;
  if (idle) dispose(idle);
  idle = handle;
  handle.expiry = window.setTimeout(
    () => dispose(handle),
    handle.loaded ? 60000 : 0,
  );
}

export default function PdfViewerClient({
  documentId,
  embedded = false,
  location,
  page,
  onPageChange,
}: PdfViewerProps) {
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState("");
  const [renderError, setRenderError] = useState("");
  const total = pdf?.numPages ?? 0;
  const lastPage = useRef<Awaited<ReturnType<Pdf["getPage"]>> | null>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const highlight = pdfHighlight(location);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const current = Math.max(1, Math.min(total || 1, Math.trunc(page) || 1));
  const file = `/documents/${encodeURIComponent(documentId)}/file`;

  const renderKey = [current, width, zoom, loadAttempt].join(":");
  useEffect(() => {
    let live = true;
    const handle = acquire(apiUrl(file + "?viewer=true"));
    handle.task.promise
      .then((document) => {
        handle.loaded = true;
        if (live) setPdf(document);
      })
      .catch((error) => {
        if (!live) return;
        dispose(handle);
        if (error?.status === 204 && loadAttempt === 0) setLoadAttempt(1);
        else setFailed(true);
      });
    return () => {
      live = false;
      release(handle);
    };
  }, [file, loadAttempt]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(0, Math.floor(entry.contentRect.width))),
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

  useEffect(() => {
    const pane = viewport.current;
    const mark = marker.current;
    if (!pane || !mark || rendered !== renderKey) return;
    const box = mark.getBoundingClientRect(),
      view = pane.getBoundingClientRect();
    pane.scrollBy({
      left: box.left - view.left + (box.width - pane.clientWidth) / 2,
      top:
        box.top - view.top + Math.min(0, (box.height - pane.clientHeight) / 2),
    });
  }, [location, rendered, renderKey]);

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
          href={`${apiUrl(file)}#page=${embedded ? page : current}`}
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
        {failed ? (
          <div>
            <p role="alert">
              Không tải được PDF. Hãy thử lại hoặc dùng liên kết “Mở PDF gốc”.
            </p>
            <button
              className="button"
              onClick={() => {
                setFailed(false);
                setLoadAttempt((n) => n + 1);
              }}
            >
              Thử tải PDF lại
            </button>
          </div>
        ) : !pdf ? (
          <p role="status">Đang tải PDF…</p>
        ) : embedded && current !== page ? (
          <p role="alert">
            Trang trích dẫn {page} nằm ngoài phạm vi PDF gốc ({total} trang).
          </p>
        ) : renderError === renderKey ? (
          <p role="alert">
            Không dựng được trang PDF. Hãy dùng liên kết “Mở PDF gốc”.
          </p>
        ) : (
          width > 0 && (
            <Page
              key={current}
              pdf={pdf}
              suspense={false}
              pageNumber={current}
              width={width * zoom}
              devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              onRenderSuccess={(loaded) => {
                if (
                  lastPage.current &&
                  lastPage.current.pageNumber !== loaded.pageNumber
                )
                  lastPage.current.cleanup();
                lastPage.current = loaded;
                setRendered(renderKey);
              }}
              onRenderError={() => setRenderError(renderKey)}
              loading={<p role="status">Đang dựng trang {current}…</p>}
              error={
                <p role="alert">
                  Không dựng được trang PDF. Hãy dùng liên kết “Mở PDF gốc”.
                </p>
              }
            >
              {location && highlight && rendered === renderKey && (
                <span
                  ref={marker}
                  role="img"
                  aria-label={
                    "Vị trí " + locationLabels[location.level] + " trên PDF"
                  }
                  className="pdf-highlight"
                  data-level={location.level}
                  style={highlight}
                />
              )}
            </Page>
          )
        )}
      </div>
    </div>
  );
}
