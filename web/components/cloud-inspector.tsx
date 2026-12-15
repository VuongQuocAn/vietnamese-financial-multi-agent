import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Copy, FileText, Search, X } from "lucide-react";
import { formula, publicText } from "@/lib/reading";
import {
  count,
  kinds,
  sectionName,
  type Cloud,
  type CloudNode,
  type Pin,
} from "@/lib/cloud";
import { palette } from "@/lib/cloud-geometry";
import { PdfViewer } from "./evidence/pdf-viewer";
import { pinParams, useCloud } from "./use-cloud";

export function origin(n: CloudNode) {
  return n.origin === "demo"
    ? "Mẫu PDF"
    : n.origin === "upload"
      ? "Tải lên"
      : "Kho nghiên cứu";
}
function scopeLabel(n: CloudNode) {
  return n.scope === "separate"
    ? "Riêng lẻ"
    : n.scope === "consolidated"
      ? "Hợp nhất"
      : "Chưa rõ loại";
}
export function symbol(n: CloudNode) {
  const [color, , shape] = palette[n.group || n.kind];
  return (
    <i
      aria-hidden
      className={"glyph g" + shape}
      style={{ background: color }}
    />
  );
}
type Select = (n: CloudNode) => void;
export function NodeList({
  nodes,
  select,
}: {
  nodes: CloudNode[];
  select: Select;
}) {
  const [limit, set] = useState(35);
  return (
    <div className="cg-list">
      {nodes.slice(0, limit).map((n) => (
        <button
          key={n.id + (n.pin?.document || "")}
          onClick={() => select(n)}
          data-kind={n.kind}
        >
          {symbol(n)}
          <span>
            {publicText(
              n.kind === "section" ? sectionName(n.label) : n.label,
              kinds[n.kind],
            )}
            <small>
              {n.kind === "company"
                ? publicText(n.name || "") +
                  (n.reports
                    ? " · " + count(n.reports) + " báo cáo"
                    : " · Mở cụm")
                : n.kind === "report"
                  ? origin(n) +
                    " · " +
                    scopeLabel(n) +
                    " · " +
                    (n.status === "unavailable"
                      ? "Thiếu dữ liệu"
                      : n.status === "indexing"
                        ? "Đang lập chỉ mục"
                        : count(n.tables) + " bảng")
                  : [
                      kinds[n.kind],
                      n.page && "Tr. " + n.page,
                      n.pin && [n.ticker, n.year, origin(n)].join(" "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
      {limit < nodes.length && (
        <button onClick={() => set(limit + 35)}>
          Xem thêm {Math.min(35, nodes.length - limit)} mục
        </button>
      )}
    </div>
  );
}
export function SearchBox({
  select,
  pin,
  library,
}: {
  select: Select;
  pin?: Pin;
  library?: string;
}) {
  const [value, type] = useState(""),
    [query, search] = useState(""),
    [cursor, offset] = useState(0),
    [local, restrict] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  function close() {
    type("");
    search("");
    offset(0);
  }
  useEffect(() => {
    const t = setTimeout(() => {
      search(value.trim());
      offset(0);
    }, 270);
    return () => clearTimeout(t);
  }, [value]);
  const q = pinParams(local ? pin : undefined);
  q.set("scope", "search");
  if (library) q.set("library", library);
  q.set("q", query);
  q.set("cursor", String(cursor));
  const { entry, error } = useCloud(
    query && query === value.trim() ? q.toString() : "",
  );
  const data = entry?.data;
  const companies = new Map<string, CloudNode>();
  if (!local)
    for (const n of data?.nodes || []) {
      if (
        n.kind === "report" &&
        n.company &&
        n.ticker &&
        n.ticker.toLowerCase() === query.toLowerCase()
      )
        companies.set(n.company, {
          id: "company:" + n.company,
          company: n.company,
          label: n.ticker,
          kind: "company",
          name: n.name,
        });
    }
  return (
    <div
      className="cg-search"
      ref={host}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      onBlur={(e) => {
        if (!host.current?.contains(e.relatedTarget)) close();
      }}
    >
      <Search size={17} />
      <input
        aria-label="Tìm trong đồ thị"
        maxLength={180}
        value={value}
        placeholder="Tìm doanh nghiệp, năm, chỉ tiêu…"
        onChange={(e) => type(e.target.value)}
      />
      {value && (
        <button aria-label="Xóa tìm kiếm" onClick={close}>
          <X size={15} />
        </button>
      )}
      {value.trim() && (
        <div
          className="cg-pop results"
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest("input")) e.preventDefault();
          }}
        >
          {pin && (
            <label>
              <input
                type="checkbox"
                checked={local}
                onChange={(e) => {
                  restrict(e.target.checked);
                  offset(0);
                }}
              />{" "}
              Trong báo cáo này
            </label>
          )}
          <small role="status">
            {error ||
              (!data
                ? "Đang tìm…"
                : count(data.total) +
                  " kết quả" +
                  (data.indexing ? " · Đang lập chỉ mục" : ""))}
          </small>
          {data && (
            <>
              <NodeList
                nodes={[...companies.values()]}
                select={(n) => {
                  select(n);
                  close();
                }}
              />
              <NodeList
                key={query + cursor}
                nodes={data.nodes}
                select={(n) => {
                  select(n);
                  close();
                }}
              />
              {cursor > 0 && <button onClick={() => offset(0)}>Về đầu</button>}
              {data.next != null && (
                <button onClick={() => offset(data.next!)}>Tiếp theo</button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
export function ReportInfo({ n }: { n: CloudNode }) {
  return (
    <div className="cg-info">
      <strong>{publicText(n.name || n.label)}</strong>
      <p>{[origin(n), scopeLabel(n), n.year].join(" · ")}</p>
      <p>
        {count(n.pages)} trang OCR · {count(n.tables)} bảng · {count(n.facts)}{" "}
        dữ kiện
      </p>
      <details>
        <summary>Phiên dữ liệu</summary>
        {n.filename && <p>{publicText(n.filename)}</p>}
        <p>Snapshot · {n.pin?.snapshot_id.slice(-12)}</p>
        {n.pin?.attempt && <p>Lần xử lý · {n.pin.attempt.slice(-8)}</p>}
      </details>
    </div>
  );
}

const relations: Record<string, string> = {
  associated_with: "Liên quan",
  from_source: "Lấy từ",
  used_in: "Dùng trong",
};
export function Evidence({
  n,
  data,
  open,
  expand,
}: {
  n: CloudNode;
  data: Cloud;
  open: (id: string) => void;
  expand?: () => void;
}) {
  const [copied, set] = useState("");
  const [page, show] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const d = n.detail;
  const doc = data.report?.pin?.document;
  const refs = Object.entries(data.citation_map || {}).filter(
    ([, id]) => id === n.id,
  );
  const links = data.edges.filter(
    (e) => e.source === n.id || e.target === n.id,
  );
  const [limit, more] = useState(14);
  const related = data.nodes.filter((other) =>
    links.some(
      (e) =>
        other.id !== n.id && (e.source === other.id || e.target === other.id),
    ),
  );
  if (!d) return null;
  const value = d.value;
  const heading = d.label || d.title || n.section || kinds[n.kind];
  return (
    <>
      <div className="cg-info">
        <small>
          {sectionName(d.title || n.section || "")} · Trang {n.page}
        </small>
        <h3>{publicText(sectionName(heading), kinds[n.kind])}</h3>
        {value != null && (
          <div className={value.length < 30 ? "cg-value" : "cg-text"}>
            {value || "Ô trống"} {d.unit && <small>{d.unit}</small>}
          </div>
        )}
        <p>
          {[d.column, d.period && !d.column?.includes(d.period) && d.period]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {refs.length > 0 && (
          <p className="cg-match">
            <Check size={14} /> Khớp vị trí trích dẫn{" "}
            {refs.map(([i]) => "[" + (Number(i) + 1) + "]").join(" ")}
          </p>
        )}
        <div className="cg-actions">
          {doc && data.report?.pdf && n.page ? (
            <button
              className="cg-primary"
              onClick={() => {
                show(n.page!);
                modal.current?.showModal();
              }}
            >
              <FileText size={15} />
              Mở PDF
            </button>
          ) : (
            <small>Chỉ có nguồn OCR</small>
          )}
          {value && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(value);
                  set("Đã chép");
                } catch {
                  set("Hãy chọn và chép thủ công");
                }
              }}
            >
              <Copy size={14} />
              {copied || "Sao chép"}
            </button>
          )}
          {expand && <button onClick={expand}>Mở rộng lân cận</button>}
        </div>
      </div>
      {d.row && (
        <>
          <h4>Dòng trong bảng gốc</h4>
          <div className="cg-row">
            {d.row.map((v, i) => {
              const cell = d.cell_nodes?.[i];
              return (
                <button
                  key={i}
                  disabled={!cell}
                  aria-current={
                    cell === n.id || d.pointer?.endsWith("/" + i)
                      ? "true"
                      : undefined
                  }
                  onClick={() => cell && open(cell)}
                >
                  <small>{d.columns?.[i] || "Cột " + (i + 1)}</small>
                  {v || "—"}
                </button>
              );
            })}
          </div>
        </>
      )}
      {d.table_rows && (
        <>
          <h4>Cột trong bảng</h4>
          <p>{d.columns?.join(" · ")}</p>
          <h4>Chọn dòng</h4>
          <div className="cg-list">
            {d.table_rows.map((row, i) => (
              <button
                key={i}
                disabled={!row.node}
                onClick={() => row.node && open(row.node)}
              >
                {row.label || "Dòng " + (i + 1)}
              </button>
            ))}
          </div>
        </>
      )}
      {links.length > 0 && (
        <>
          <h4>Quan hệ EF-EG trong vùng · {links.length}</h4>
          <div className="cg-list">
            {links.slice(0, limit).map((e, i) => {
              const target = related.find(
                (o) => o.id === (e.source === n.id ? e.target : e.source),
              );
              return (
                target && (
                  <button key={i} onClick={() => open(target.id)}>
                    {symbol(target)}
                    <span>
                      <small>
                        {e.source === n.id ? "→ " : "← "}
                        {relations[e.relation] || e.relation} ·{" "}
                        {kinds[target.kind]}
                      </small>
                      {target.label}
                    </span>
                  </button>
                )
              );
            })}
            {links.length > limit && (
              <button onClick={() => more(limit + 20)}>Thêm quan hệ</button>
            )}
          </div>
        </>
      )}
      <details className="cg-technical">
        <summary>Định danh nguồn</summary>
        <p>{d.pointer}</p>
        <p>{n.id}</p>
        <p>{data.report?.pin?.snapshot_id}</p>
      </details>
      <dialog
        className="cg-pdf"
        aria-label="PDF gốc"
        ref={modal}
        onClose={() => show(0)}
      >
        <header>
          PDF gốc · {data.report?.label}
          <button aria-label="Đóng PDF" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </header>
        {page > 0 && doc && (
          <PdfViewer
            embedded
            page={page}
            documentId={doc}
            location={page === n.page ? d.location : undefined}
            onPageChange={show}
          />
        )}
      </dialog>
    </>
  );
}

export function Proofs({
  nodes,
  cite,
  step,
}: {
  nodes: CloudNode[];
  cite: (i: number) => void;
  step: string;
}) {
  return (
    <div className="cg-proof">
      <h4>Đường lập luận</h4>
      {nodes.map((n) => (
        <article key={n.id} className={n.id === step ? "replaying" : ""}>
          <small>{kinds[n.kind]}</small>
          <strong>{n.label}</strong>
          {n.proof ? (
            <p>
              {formula(n.proof).map(({ op, text }, i) =>
                op ? (
                  <span key={i} title={op.role || op.column || text}>
                    {text}{" "}
                    {(op.citations ?? [op.citation]).map((j) => (
                      <button key={j} onClick={() => cite(j - 1)}>
                        [{j}]
                      </button>
                    ))}
                  </span>
                ) : (
                  text
                ),
              )}
            </p>
          ) : null}
          {Array.from(new Set(n.refs)).map((i) => (
            <button key={i} onClick={() => cite(i - 1)}>
              Nguồn [{i}]
            </button>
          ))}
        </article>
      ))}
      <small>
        Đường màu cam nối toán hạng với phép tính. Đường hồng nối trích dẫn với
        kết luận. Chỉ vẽ nguồn khớp báo cáo đang mở. Các cạnh EF-EG không thể
        hiện hành trình của tác nhân.
      </small>
    </div>
  );
}
