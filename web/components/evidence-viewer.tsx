"use client";

import { WorkspaceLink } from "./account";
import { apiUrl } from "@/lib/documents";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { pdfHighlight, locationLabels, type PdfLocation } from "@/lib/evidence";
import { deletedSource, graphLink, type Run } from "@/lib/api";
import {
  CitationExcerpt,
  citationInfo,
  SourceDetails,
} from "./citation-preview";
import { PdfViewer } from "./evidence/pdf-viewer";

export function EvidenceViewer({
  run,
  number,
  request,
  onOpen,
  onClose,
}: {
  run: Run;
  number: number;
  request?: number;
  onOpen: (number: number) => void;
  onClose: () => void;
}) {
  const info = citationInfo(run, number);
  const [anchor, setAnchor] = useState<{
    path: string;
    location?: PdfLocation;
  }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const selection = info?.path + ":" + request;
  const [position, setPosition] = useState({
    selection,
    page: info?.citation.page,
  });
  if (position.selection !== selection) {
    setPosition({ selection, page: info?.citation.page });
  }

  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && !dialog.current?.contains(active)) {
      opener.current = active;
      dialog.current
        ?.querySelector<HTMLElement>(".reader-close")
        ?.focus({ preventScroll: true });
    }
  }, [selection]);

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const compact = matchMedia("(max-width: 1000px)");
    const open = () => {
      panel.close();
      if (compact.matches || expanded) panel.showModal();
      else panel.show();
    };
    open();
    compact.addEventListener("change", open);
    return () => {
      compact.removeEventListener("change", open);
      panel.close();
    };
  }, [expanded]);

  useLayoutEffect(
    () => () => {
      const target = opener.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    },
    [],
  );

  function escape() {
    if (expanded) setExpanded(false);
    else onClose();
  }

  if (!info) return null;
  const { citation, name, pin, path } = info;
  const location =
    citation.location ?? (anchor?.path === path ? anchor.location : null);
  const page = position.page ?? citation.page;
  const sources = run.result?.citations ?? [];
  const file =
    pin && apiUrl("/documents/" + encodeURIComponent(pin.document) + "/file");
  return (
    <aside className="evidence-viewer" aria-label="Bằng chứng">
      <dialog
        ref={dialog}
        className="reader-panel"
        aria-label="Xem nguồn trích dẫn"
        onCancel={(e) => {
          e.preventDefault();
          escape();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.currentTarget.matches(":modal")) {
            e.preventDefault();
            escape();
          }
        }}
      >
        <header className="reader-header">
          <FileText size={18} aria-hidden />
          {sources.length > 1 ? (
            <select
              className="reader-source"
              value={number}
              aria-label="Chọn nguồn trích dẫn"
              onChange={(e) => onOpen(Number(e.currentTarget.value))}
            >
              {sources.map((c, i) => (
                <option
                  key={i}
                  value={i + 1}
                  disabled={deletedSource(run, i + 1)}
                >
                  [{i + 1}] {citationInfo(run, i + 1)?.name || "Nguồn đã xóa"} ·
                  Tr. {c.page}
                </option>
              ))}
            </select>
          ) : (
            <strong className="reader-source">
              [{number}] {name} · Tr. {citation.page}
            </strong>
          )}
          {file && (
            <a
              href={file}
              download={name + ".pdf"}
              className="icon-button"
              aria-label="Tải PDF"
              title="Tải PDF"
            >
              <Download size={17} />
            </a>
          )}
          <button
            type="button"
            className="icon-button reader-expand"
            aria-label={expanded ? "Thu gọn" : "Toàn màn hình"}
            title={expanded ? "Thu gọn" : "Toàn màn hình"}
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
          <button
            type="button"
            className="icon-button reader-close"
            aria-label="Đóng nguồn và quay lại hội thoại"
            title="Quay lại hội thoại"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>
        <div className="reader-note">
          <span>
            {pin
              ? page !== citation.page
                ? "Đang xem trang khác."
                : location && pdfHighlight(location)
                  ? "Định vị đến " +
                    locationLabels[location.level] +
                    " trên PDF."
                  : "PDF chỉ định vị đến trang."
              : "Nguồn này chưa có PDF gốc. Đang hiển thị dữ liệu OCR."}
          </span>
          <WorkspaceLink
            prefetch={false}
            href={graphLink(run.session, run, number - 1)}
            target="_blank"
            rel="noreferrer"
          >
            Khám phá EF-EG <ArrowUpRight size={14} />
          </WorkspaceLink>
        </div>
        <div
          key={path}
          className="reader-reference"
          tabIndex={0}
          role="region"
          aria-label={"Trích dẫn " + number + ", trang " + citation.page}
        >
          <SourceDetails info={info} />
          <CitationExcerpt info={info} onLocation={setAnchor} />
        </div>
        {pin && (
          <>
            {page !== citation.page && (
              <button
                className="reader-return"
                type="button"
                onClick={() => setPosition({ selection, page: citation.page })}
              >
                Về trang trích dẫn {citation.page}
              </button>
            )}
            <PdfViewer
              embedded
              documentId={pin.document}
              location={page === citation.page ? location : undefined}
              page={page}
              onPageChange={(next) => setPosition({ selection, page: next })}
            />
          </>
        )}
      </dialog>
    </aside>
  );
}
