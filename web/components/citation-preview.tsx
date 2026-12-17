"use client";

import { apiUrl } from "@/lib/documents";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { BookOpen } from "lucide-react";
import type { PdfLocation } from "@/lib/evidence";
import { deletedSource, type Run } from "@/lib/api";

export function citationInfo(run: Run, number: number) {
  const citation = run.result?.citations?.[number - 1];
  if (!citation || deletedSource(run, number)) return;
  const source = run.reading?.sources.find((s) => s.number === number);
  const pin = citation.report ?? run.result?.report;
  const distinguishScope =
    source?.scope &&
    run.reading?.sources.some(
      (s) => s.scope && s.scope !== source.scope && s.period === source.period,
    );
  return {
    citation,
    source,
    name: source?.name
      ? source.name + (distinguishScope ? " · " + source.scope : "")
      : "Báo cáo " + number,
    pin: pin?.filing === citation.filing ? pin : undefined,
    path:
      "/runs/" + encodeURIComponent(run.id) + "/citations/" + (number - 1),
  };
}

type Info = NonNullable<ReturnType<typeof citationInfo>>;
type Row = { columns: string[]; rows: string[][] };

function isRowTable(data: unknown): data is Row {
  if (!data || typeof data !== "object") return false;
  const { columns, rows } = data as Row;
  return (
    Array.isArray(columns) && Array.isArray(rows) && rows.every(Array.isArray)
  );
}

function cell(value: unknown) {
  if (value === "") return <span className="muted">Ô trống</span>;
  if (typeof value === "string" || typeof value === "number") return value;
  return "—";
}

function TableExcerpt({ table, preview }: { table: Row; preview: boolean }) {
  const rows = preview ? table.rows.slice(0, 3) : table.rows;
  return (
    <div className="reader-table">
      <table>
        <thead>
          <tr>
            {table.columns.map((v, i) => (
              <th key={i} scope="col">
                {cell(v)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, c) => (
                <td key={c}>{cell(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length < table.rows.length && (
        <p>Đang xem {rows.length} dòng đầu bảng.</p>
      )}
    </div>
  );
}

export function CitationExcerpt({
  info,
  preview = false,
  onLocation,
}: {
  info: Info;
  preview?: boolean;
  onLocation?: (value: { path: string; location?: PdfLocation }) => void;
}) {
  const { citation, source, path } = info;
  const raw = citation.source_value;
  const anchor = citation.pointer?.match(/\/rows\/(\d+)(?:\/(\d+))?$/);
  const rowIndex = anchor && Number(anchor[1]);
  const column = anchor?.[2] !== undefined ? Number(anchor[2]) : undefined;
  const [row, setRow] = useState<Row | null | undefined>();
  // Only the row endpoint expands a pointer into its original headers and cells.
  useEffect(() => {
    if (rowIndex == null && (!onLocation || citation.location)) return;
    const controller = new AbortController();
    fetch(apiUrl(path + "/excerpt"), { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) {
          onLocation?.({ path, location: data?.location });
          if (rowIndex != null)
            setRow(
              data?.level === "row" && isRowTable(data.value)
                ? data.value
                : null,
            );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && rowIndex != null) setRow(null);
      });
    return () => controller.abort();
  }, [path, rowIndex, onLocation, citation.location]);

  const table =
    raw && typeof raw === "object" && "table" in raw ? raw.table : raw;
  const values = row?.rows[0] ?? (Array.isArray(raw) ? raw : undefined);
  const exactCell = column !== undefined && values && column < values.length;
  const level =
    rowIndex != null
      ? column == null
        ? "Dòng " + (rowIndex + 1)
        : "Dòng " + (rowIndex + 1) + ", cột " + (column + 1)
      : isRowTable(table)
        ? "Bảng"
        : typeof raw === "string"
          ? "Đoạn trích"
          : "Trang " + citation.page;
  const text = source?.excerpt || (typeof raw === "number" ? raw : null);
  return (
    <div className="reader-excerpt">
      <div className="reader-level">{level} · OCR</div>
      {source?.title && <strong>{source.title}</strong>}
      {values?.length ? (
        <dl className="reader-row" data-level={exactCell ? "cell" : "row"}>
          {values.map((v, i) => (
            <div
              key={i}
              className={i === column ? "reader-highlight" : undefined}
            >
              <dt>{cell(row?.columns[i] || "Cột " + (i + 1))}</dt>
              <dd>{cell(v)}</dd>
            </div>
          ))}
        </dl>
      ) : isRowTable(table) ? (
        <TableExcerpt table={table} preview={preview} />
      ) : rowIndex != null && row === undefined ? (
        <p role="status">Đang tải dòng trích dẫn…</p>
      ) : text != null ? (
        <>
          {source?.label && <p>{source.label}</p>}
          {source?.column && <p className="muted">{source.column}</p>}
          <p className={column !== undefined ? "reader-highlight" : undefined}>
            {text}
          </p>
        </>
      ) : (
        <p>Chưa có trích đoạn cho trang này.</p>
      )}
      {row === null && (
        <p role="status">Không tải được dòng đầy đủ từ phiên báo cáo đã lưu.</p>
      )}
    </div>
  );
}

export function SourceDetails({ info }: { info: Info }) {
  const { name, source } = info;
  const details = [source?.company, source?.period, source?.scope]
    .filter((part) => part && !name.includes(part))
    .join(" · ");
  return details ? <p className="reader-details">{details}</p> : null;
}

export function CitationLink({
  run,
  number,
  onOpen,
  chip,
  children,
}: {
  run: Run;
  number: number;
  onOpen: (number: number) => void;
  chip?: boolean;
  children?: ReactNode;
}) {
  const info = citationInfo(run, number);
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<React.CSSProperties>();
  const keep = () => clearTimeout(timer.current);
  function dismiss() {
    keep();
    setPosition(undefined);
  }
  function leave() {
    keep();
    timer.current = setTimeout(() => {
      if (
        trigger.current !== document.activeElement &&
        !preview.current?.matches(":hover")
      )
        dismiss();
    }, 160);
  }
  function show(el: HTMLElement) {
    keep();
    const r = el.getBoundingClientRect();
    const width = Math.min(530, innerWidth - 20);
    const below = innerHeight - r.bottom - 16;
    const above = r.top - 16;
    const upwards = below < 285 && above > below;
    setPosition({
      width,
      left: Math.max(
        10,
        Math.min(innerWidth - width - 10, r.left + r.width / 2 - width / 2),
      ),
      top: upwards ? "auto" : r.bottom + 6,
      bottom: upwards ? innerHeight - r.top + 6 : "auto",
      maxHeight: Math.min(350, Math.max(0, upwards ? above : below)),
    });
  }
  useLayoutEffect(() => {
    const box = preview.current;
    const el = trigger.current;
    if (!position || !box || !el) return;
    const anchor = el.getBoundingClientRect();
    box.showPopover();
    const check = () => {
      const r = el.getBoundingClientRect();
      if (
        Math.abs(r.top - anchor.top) > 1 ||
        Math.abs(r.left - anchor.left) > 1
      )
        box.hidePopover();
    };
    const hide = () => box.hidePopover();
    document.addEventListener("scroll", check, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("scroll", check, true);
      window.removeEventListener("resize", hide);
    };
  }, [position]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (deletedSource(run, number))
    return (
      <span className="muted" title="Tài liệu nguồn đã bị xóa">
        {children || "[" + number + "]"} · Đã xóa nguồn
      </span>
    );
  if (!info) return <>{children}</>;
  const { citation, name, path, pin } = info;
  const previewImage =
    process.env.NEXT_PUBLIC_FINTRACE_MODE !== "cloud" || run.scope === "personal";
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={
          chip
            ? "source-chip"
            : children
              ? "inline-cite operand-cite"
              : "inline-cite"
        }
        aria-label={
          children
            ? undefined
            : "Nguồn " + number + ", " + name + ", trang " + citation.page
        }
        aria-describedby={position ? id : undefined}
        aria-haspopup="dialog"
        onPointerEnter={(e) => {
          if (e.pointerType === "touch") return;
          const el = e.currentTarget;
          keep();
          timer.current = setTimeout(() => show(el), 120);
        }}
        onPointerLeave={leave}
        onFocus={(e) => {
          if (
            e.currentTarget.matches(":focus-visible") &&
            !(
              e.relatedTarget instanceof Element &&
              e.relatedTarget.closest(".reader-panel")
            )
          )
            show(e.currentTarget);
        }}
        onBlur={leave}
        onClick={(e) => {
          dismiss();
          e.currentTarget.focus({ preventScroll: true });
          onOpen(number);
        }}
      >
        {chip && <BookOpen size={14} aria-hidden />}
        {children}
        <span>[{number}]</span>
        {chip && (
          <span>
            {name} · Tr. {citation.page}
          </span>
        )}
      </button>
      {position &&
        createPortal(
          <div
            ref={preview}
            id={id}
            role="tooltip"
            popover="auto"
            className="citation-pop"
            style={position}
            onToggle={(e) => {
              if (e.newState === "closed") dismiss();
            }}
            onPointerEnter={keep}
            onPointerLeave={leave}
          >
            <strong>
              [{number}] {name} · Trang {citation.page}
            </strong>
            <SourceDetails info={info} />
            <div className="reader-preview">
              {pin && previewImage && (
                <Image
                  unoptimized
                  width={110}
                  height={155}
                  src={apiUrl(path + "/image")}
                  alt={"Ảnh trang " + citation.page}
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              )}
              <CitationExcerpt key={path} info={info} preview />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
