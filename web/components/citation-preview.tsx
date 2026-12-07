"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen } from "lucide-react";
import { graphLink, type Run } from "@/lib/api";

function SourceExcerpt({
  value,
  answer,
  level,
}: {
  value: unknown;
  answer: string;
  level?: string;
}) {
  if (typeof value === "string") return <p>{value}</p>;
  if (Array.isArray(value)) return <p>{value.join(" · ")}</p>;
  if (!value || typeof value !== "object")
    return <p>Nguồn được ghim ở mức trang.</p>;
  const data = value as {
    columns?: string[];
    rows?: string[][];
    text?: string;
    table?: unknown;
  };
  if (data.table) return <SourceExcerpt value={data.table} answer={answer} />;
  if (!data.rows) return <p>{data.text || "Nguồn được ghim ở mức trang."}</p>;
  // Position the visible excerpt within the cited table. This is not a cell-level citation.
  const digits = (s: string) => s.replace(/[.,\s]/g, "");
  const values = (answer.match(/\d+(?:[., ]\d{3})+/g) || []).map(digits);
  const start = data.rows.findIndex((row) =>
    row.some((c) => values.includes(digits(String(c)))),
  );
  return (
    <>
      <small>{level === "row" ? "Dòng được dẫn" : "Nguồn ở mức bảng"}</small>
      <div className="cite-table">
        <table>
          <thead>
            <tr>
              {data.columns?.map((x, i) => (
                <th key={i}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows
              .slice(Math.max(0, start), Math.max(0, start) + 3)
              .map((r, i) => (
                <tr key={i}>
                  {r.map((x, j) => (
                    <td key={j}>{x}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
export function AnswerCitations({
  run,
  index,
  onSource,
}: {
  run: Run;
  index: number;
  onSource?: (n: number) => void;
}) {
  const result = run.result!;
  const [open, setOpen] = useState<{
    n: number;
    left: number;
    top: number;
    height: number;
  } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [excerpts, setExcerpts] = useState<
    Record<number, { name: string; value: unknown; level: string }>
  >({});
  const active = open?.n;
  useEffect(() => {
    if (active === undefined || excerpts[active]) return;
    let live = true;
    fetch(`/api/runs/${run.id}/citations/${active}/excerpt`)
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => {
        if (live && x) setExcerpts((old) => ({ ...old, [active]: x }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [run.id, active, excerpts]);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function keep() {
    clearTimeout(closeTimer.current);
  }
  function close() {
    keep();
    closeTimer.current = setTimeout(() => setOpen(null), 200);
  }
  function show(n: number, el: HTMLElement) {
    keep();
    onSource?.(n + 1);
    trigger.current = el;
    const r = el.getBoundingClientRect(),
      bottom =
        document.querySelector(".composer-area")?.getBoundingClientRect().top ||
        innerHeight;
    const width = Math.min(640, innerWidth - 24);
    const below = bottom - r.bottom - 10,
      above = r.top - 10;
    const height = Math.min(320, Math.max(above, below));
    const top =
      below >= height ? r.bottom + 4 : Math.max(4, r.top - height - 4);
    setOpen({
      n,
      left: Math.max(8, Math.min(r.left, innerWidth - width - 8)),
      top,
      height,
    });
  }
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (
        !panel.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        trigger.current?.focus();
        setOpen(null);
      }
    };
    const resize = () => setOpen(null);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", resize);
    };
  }, [open]);
  function url(n: number) {
    const c = result.citations[n];
    const pin = c.report || result.report;
    return pin
      ? `/evidence/${pin.document}?${new URLSearchParams({ page: String(c.page), attempt: pin.attempt, run: run.id, session: run.session, citation: String(n) })}`
      : graphLink(run.session, run, n);
  }
  function link(n: number, chip: boolean) {
    const c = result.citations[n];
    if (!c) return `[${n + 1}]`;
    return (
      <a
        key={n}
        href={url(n)}
        className={chip ? "source-chip" : "inline-cite"}
        aria-label={`Nguồn ${n + 1}, ${c.filing}, trang ${c.page}`}
        aria-haspopup="dialog"
        onMouseEnter={(e) => show(n, e.currentTarget)}
        onFocus={(e) => show(n, e.currentTarget)}
        onBlur={close}
        onMouseLeave={close}
        onClick={(e) => {
          e.preventDefault();
          show(n, e.currentTarget);
          panel.current?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab" && !e.shiftKey && open?.n === n) {
            e.preventDefault();
            panel.current?.querySelector("a")?.focus();
          }
        }}
      >
        {chip && <BookOpen size={14} />} [{n + 1}]
        {chip &&
          ` ${excerpts[n]?.name || result.report_filename || (result.report && c.filing.startsWith("DOC") ? "Báo cáo PDF" : c.filing)} · Trang ${c.page}`}
      </a>
    );
  }
  const ref = open && result.citations[open.n];
  const hasPdf = ref?.report || result.report;
  return (
    <>
      <div className="answer-text" data-testid={`answer-${index}`}>
        {(run.presentation?.answer || result.answer)
          .split(/(\[\d+\])/g)
          .map((s, i) => (
            <span key={i}>
              {/^\[\d+\]$/.test(s)
                ? link(Number(s.slice(1, -1)) - 1, false)
                : s}
            </span>
          ))}
      </div>
      <div className="citations">
        {result.citations?.map((_, n) => link(n, true))}
      </div>
      {open &&
        ref &&
        createPortal(
          <div
            className="citation-pop"
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label="Xem nhanh nguồn"
            style={{ top: open.top, left: open.left, maxHeight: open.height }}
            onMouseEnter={keep}
            onMouseLeave={close}
            onFocus={keep}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) close();
            }}
          >
            <header>
              <strong>
                {excerpts[open.n]?.name || ref.filing} · Trang {ref.page}
              </strong>
              {hasPdf && (
                <a href={graphLink(run.session, run, open.n)}>Khám phá EF-EG</a>
              )}
              <a href={url(open.n)}>
                {" "}
                {hasPdf ? "Mở trang gốc" : "Mở nguồn JSON"} ↗
              </a>
            </header>
            <div className="cite-body">
              {hasPdf && (
                <img
                  src={`/api/runs/${run.id}/citations/${open.n}/image`}
                  alt={`Trang PDF ${ref.page}`}
                />
              )}
              <div>
                <SourceExcerpt
                  value={excerpts[open.n]?.value ?? ref.source_value}
                  level={excerpts[open.n]?.level}
                  answer={result.answer}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
