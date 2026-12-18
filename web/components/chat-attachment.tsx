"use client";
import { useEffect, useState } from "react";
import { WorkspaceLink as Link } from "./account";
import { Check, CircleAlert, FileText, Network, Pause, X } from "lucide-react";
import { useAccount } from "./account";
import { ProcessingPanel } from "./processing-panel";
import { MetadataForm } from "./metadata-review";
import {
  active,
  api,
  apiUrl,
  canAsk,
  canEditDocument,
  pageProgress,
  processingLabel,
  type Document,
} from "@/lib/documents";
import type { Pin } from "@/app/chat/background-jobs";
import "@/app/documents/documents.css";

export function fileSize(bytes: number) {
  return (
    (bytes / 1048576).toLocaleString("vi-VN", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    }) + " MiB"
  );
}

function Illustration({ phase }: { phase: string }) {
  if (phase === "ready")
    return <Check className="pdf-done" size={32} aria-hidden />;
  if (phase === "paused") return <Pause size={32} aria-hidden />;
  if (phase === "attention") return <CircleAlert size={32} aria-hidden />;
  const graph = ["graph", "visualization"].includes(phase);
  const reading = ["inspection", "metadata", "extraction"].includes(phase);
  return (
    <svg
      aria-hidden
      className="pdf-art"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      viewBox="0 0 148 86"
    >
      <g className={phase === "upload" ? "pdf-lift" : ""}>
        <rect x="7" y="5" width="57" height="75" rx="5" fill="var(--surface)" />
        <path
          opacity=".7"
          d="M17 17h29m-29 6h18M17 32h37v30H17zM17 42h37M17 52h37M35 32v30M17 70h30"
        />
        {[0, 1, 2].map((i) => (
          <rect
            key={i}
            className={reading ? "pdf-cell" : ""}
            style={{ animationDelay: i * 0.35 + "s" }}
            x="38"
            y={35 + i * 10}
            width="13"
            height="4"
            rx="1"
            stroke="none"
            fill="var(--success)"
          />
        ))}
        {reading && <path className="pdf-scan" d="M2 15H69" strokeWidth="3" />}
      </g>
      {graph && (
        <>
          <path
            d="M53 37L88 12 110 44 88 72 53 57M88 12V72M88 12L137 25 110 44 135 66 88 72M137 25L135 66"
            opacity=".48"
          />
          <path
            className="pdf-pulse"
            d="M53 37L88 12 110 44 137 25M53 57L88 72 110 44 135 66"
            stroke="var(--success)"
          />
          {[
            [88, 12],
            [88, 72],
            [137, 25],
            [135, 66],
            [110, 44],
          ].map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i === 4 ? 7 : 4}
              fill={i === 4 ? "var(--success)" : "currentColor"}
              stroke="var(--surface)"
              className="pdf-node"
              style={
                {
                  animationDelay: i * 0.12 + "s",
                  "--dx": 45 - x + "px",
                  "--dy": (i % 2 ? 57 : 37) - y + "px",
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}
      {reading &&
        [0, 1, 2].map((i) => (
          <g
            key={i}
            className="pdf-cell"
            style={{ animationDelay: i * 0.35 + "s" }}
          >
            <rect
              x="78"
              y={14 + i * 21}
              width="62"
              height="16"
              rx="3"
              fill="var(--tint)"
              stroke="none"
            />
            <path d={`M85 ${22 + i * 21}h12m8 0h6m8 0h12`} />
          </g>
        ))}
      {["validation", "canonical"].includes(phase) &&
        [0, 1, 2].map((i) => (
          <g key={i}>
            <path d={`M80 ${20 + i * 22}h30`} opacity=".45" />
            <path
              className="pdf-check"
              style={{ animationDelay: i * 0.35 + "s" }}
              d={`M118 ${20 + i * 22}l5 5 10-12`}
              stroke="var(--success)"
              strokeWidth="3"
            />
          </g>
        ))}
      {phase === "retrieval" &&
        [0, 1, 2].map((i) => (
          <g
            key={i}
            className="pdf-sort"
            style={{ animationDelay: i * 0.35 + "s" }}
          >
            <rect
              x="82"
              y={11 + i * 23}
              width="55"
              height="17"
              rx="4"
              fill="var(--tint)"
            />
            <path d={`M89 ${19 + i * 23}h6m7 0h23`} />
          </g>
        ))}
      {phase === "upload" && (
        <path
          d="M105 66V21m-15 15 15-15 15 15"
          strokeWidth="4"
          className="pdf-lift"
        />
      )}
    </svg>
  );
}

export function Uploading({
  file,
  current,
  percent,
}: {
  file: File;
  current: boolean;
  percent?: number;
}) {
  return (
    <div className="pdf-row">
      <div className="pdf-visual">
        {current ? <Illustration phase="upload" /> : <FileText aria-hidden />}
      </div>
      <div>
        <strong>{file.name}</strong>
        <small>{fileSize(file.size)}</small>
        <p role="status">
          {current
            ? percent === 100
              ? "Đã gửi tệp · Chờ máy chủ xác nhận…"
              : "Đang tải lên…"
            : "Chờ tải lên"}
        </p>
        {current && percent != null && (
          <progress aria-label="Tiến độ tải lên" max={100} value={percent} />
        )}
      </div>
    </div>
  );
}

type JobInfo = NonNullable<Document["job"]> & {
  started_at?: string;
  updated_at?: string;
  counts?: Partial<Record<"nodes" | "edges" | "facts" | "chunks", number>>;
  phase_times?: Record<string, string>;
};
function Elapsed({ job, live }: { job: JobInfo; live: boolean }) {
  const [now, time] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (!document.hidden) time(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [live]);
  const seconds = Math.max(
    0,
    Math.floor(
      ((live ? now : Date.parse(job.updated_at ?? "")) -
        Date.parse(job.started_at ?? "")) /
        1000,
    ),
  );
  if (!Number.isFinite(seconds)) return null;
  return (
    <span>
      {" "}
      · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

const labels: Record<string, string> = {
  inspection: "Kiểm tra PDF",
  metadata: "Thông tin báo cáo",
  extraction: "Đọc trang",
  validation: "Kiểm tra dữ liệu",
  canonical: "Chuẩn hóa",
  graph: "Đồ thị EF-EG",
  retrieval: "Chỉ mục",
  visualization: "Neural Cloud",
  ready: "Sẵn sàng",
};
function RecordOfWork({ job }: { job: JobInfo }) {
  const history = job.phase_times ?? {};
  const phases = Object.keys(history)
    .filter((key) => labels[key])
    .sort((a, b) => Date.parse(history[a]) - Date.parse(history[b]));
  const counts = job.counts;
  if (!counts && !phases.length) return null;
  return (
    <details className="pdf-log">
      <summary>Các bước đã ghi nhận</summary>
      {phases.length > 0 && <p>{phases.map((k) => labels[k]).join(" → ")}</p>}
      {counts && (
        <p>
          {(["nodes", "edges", "facts", "chunks"] as const)
            .filter((key) => counts[key] != null)
            .map(
              (key) =>
                counts[key]!.toLocaleString("vi-VN") +
                " " +
                {
                  nodes: "nút",
                  edges: "liên kết",
                  facts: "dữ kiện",
                  chunks: "đoạn truy xuất",
                }[key],
            )
            .join(" · ")}
        </p>
      )}
    </details>
  );
}

function Attachment({
  pin,
  stream,
  session,
  revision,
  readOnly,
  removeDisabled,
  onStatus,
  onAction,
  onRemove,
}: {
  pin: Pin;
  stream: boolean;
  session: string;
  revision: number;
  readOnly: boolean;
  removeDisabled: boolean;
  onStatus: (update: Pin) => void;
  onAction: () => void;
  onRemove: () => void;
}) {
  const id = pin.document;
  const [doc, save] = useState<Document>();
  const [tick, reload] = useState(0);
  const [error, fail] = useState("");
  const [opening, open] = useState(false);
  const [still, freeze] = useState(false);
  const { mode, publicOnly } = useAccount();
  const editable = !readOnly && canEditDocument(mode, doc ?? null);
  useEffect(() => {
    let live = true,
      failures = 0;
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function receive(d: Document) {
      if (!live || d.id !== id) return;
      save(d);
      fail("");
      onStatus({
        document: id,
        stage: d.stage,
        qa_ready: d.qa_ready,
        page_count: d.page_count,
        completed_pages: pageProgress(d.pages).done,
        coverage: d.coverage,
      });
      if (!active(d)) source?.close();
    }
    async function load() {
      try {
        const d = await api<Document>("/documents/" + id, {
          signal: AbortSignal.timeout(30000),
        });
        if (!live) return;
        receive(d);
        if (!active(d)) return;
        if (stream && failures < 2 && d.stage) {
          source = new EventSource(apiUrl("/documents/" + id + "/events"));
          source.onmessage = (e) => receive(JSON.parse(e.data));
          source.addEventListener("finished", () => source?.close());
          source.onerror = () => {
            source?.close();
            if (!live) return;
            fail(
              navigator.onLine
                ? "Đang nối lại luồng tiến độ…"
                : "Mất Internet. Tiến độ sẽ cập nhật khi có kết nối.",
            );
            failures++;
            timer = setTimeout(load, 1500);
          };
          return;
        }
        failures = 0;
      } catch (e) {
        if (!live) return;
        fail((e as Error).message);
        if (++failures >= 4) return;
      }
      timer = setTimeout(load, 3000 * 2 ** failures);
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
      source?.close();
    };
  }, [id, stream, onStatus, tick, revision]);
  function updated() {
    reload((n) => n + 1);
    onAction();
  }
  async function graph() {
    if (!doc?.latest_result || opening) return;
    open(true);
    try {
      const { url } = await api<{ url: string }>(
        `/reports/${id}/${doc.latest_result.attempt_id}/graph`,
        { method: "POST" },
      );
      const target = new URL(url, location.origin);
      if (publicOnly) target.searchParams.set("guest", "1");
      location.assign(target.href);
    } catch (e) {
      fail((e as Error).message);
      open(false);
    }
  }
  const notice = error && (
    <p role="alert">
      {error}{" "}
      <button onClick={() => reload((n) => n + 1)}>Tải lại trạng thái</button>
    </p>
  );
  if (!doc)
    return (
      <div className="pdf-row">
        <FileText aria-hidden />
        <div>{notice || "Đang mở báo cáo…"}</div>
      </div>
    );
  const job = doc.job as JobInfo | null;
  const busy = active(doc);
  const ready = canAsk(doc);
  const partial = (pin.coverage ?? doc.coverage)?.partial;
  const tally = pageProgress(doc.pages);
  const phase = busy
    ? doc.stage === "queued"
      ? "queued"
      : job?.phase
    : ready && !partial
      ? "ready"
      : doc.stage === "paused"
        ? "paused"
        : "attention";
  const name = doc.display_name || doc.filename;
  const restoring =
    busy &&
    doc.pages?.some((p) => p.state === "extracting" && !!p.attempts?.length);
  const status =
    busy && job?.stop_requested
      ? job.stop_requested === "pause"
        ? "Đang tạm dừng"
        : "Đang hủy xử lý"
      : restoring
        ? "Đang phục hồi trang"
        : job?.phase === "graph" && busy
          ? "Đang kết nối bằng chứng EF-EG"
          : processingLabel(doc);
  const metadata = doc.metadata.accepted
    ? [doc.metadata.values.company_name, doc.metadata.values.reporting_year]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <article className="chat-file" data-phase={phase} aria-label={name}>
      <div className="pdf-row">
        <div className="pdf-visual">
          {!phase || phase === "queued" ? (
            <FileText />
          ) : busy ? (
            <button
              className="pdf-toggle"
              type="button"
              title={still ? "Bật chuyển động" : "Dừng chuyển động minh họa"}
              aria-label="Dừng chuyển động minh họa"
              aria-pressed={still}
              onClick={() => freeze(!still)}
            >
              <Illustration phase={phase} />
            </button>
          ) : (
            <Illustration phase={phase} />
          )}
        </div>
        <div>
          <strong className="pdf-name" title={name}>
            {name}
          </strong>
          <small>
            {doc.page_count} trang
            {doc.size_bytes ? " · " + fileSize(doc.size_bytes) : ""}
            {job && <Elapsed live={busy} job={job} />}
          </small>
          {metadata && <small>{metadata}</small>}
          <p role="status">{status}</p>
          {!!doc.pages?.length && (!ready || partial) && (
            <div className="pdf-meter">
              <progress
                aria-label="Số trang đã xử lý"
                value={tally.done}
                max={doc.page_count}
              />
              <span>
                {tally.done}/{doc.page_count} trang ·{" "}
                {(tally.done / doc.page_count).toLocaleString("vi-VN", {
                  style: "percent",
                  maximumFractionDigits: 1,
                })}
              </span>
              {busy && tally.working > 1 && (
                <span>{tally.working} trang song song</span>
              )}
              {!!tally.issues.length && (
                <span>{tally.issues.length} trang cần kiểm tra</span>
              )}
            </div>
          )}
        </div>
        {!readOnly && (
          <button
            className="remove-report"
            disabled={removeDisabled}
            aria-label={"Gỡ báo cáo " + name}
            title="Gỡ khỏi hội thoại"
            onClick={onRemove}
          >
            <X size={18} />
          </button>
        )}
      </div>
      {notice}
      <div className="legacy-docs">
        <ProcessingPanel
          doc={doc}
          onChange={updated}
          inline={
            <>
              {ready && doc.latest_result && (
                <button className="button" disabled={opening} onClick={graph}>
                  <Network size={16} />
                  {opening ? "Đang mở…" : "Neural Cloud"}
                </button>
              )}
              {ready && !readOnly && !removeDisabled && (
                <button
                  className="button"
                  onClick={() => document.getElementById("question")?.focus()}
                >
                  Hỏi ngay
                </button>
              )}
              <Link
                prefetch={false}
                className="button"
                href={
                  "/documents/" +
                  id +
                  (readOnly ? "" : "?session=" + encodeURIComponent(session))
                }
              >
                Báo cáo
              </Link>
            </>
          }
        />
        {editable &&
          (doc.stage === "needs_confirmation" ||
            doc.state === "needs_metadata") && (
            <MetadataForm doc={doc} onSaved={updated} />
          )}
      </div>
      {job && <RecordOfWork job={job} />}
    </article>
  );
}
export default Attachment;
