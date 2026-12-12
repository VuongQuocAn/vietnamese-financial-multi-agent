"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FileText,
  GitBranch,
  Network,
} from "lucide-react";
import { api, type Run } from "@/lib/api";
import {
  GraphScene,
  cellColumn,
  styles,
  tableName,
  titleOf,
  type GraphData,
  type GraphNode,
} from "./graph-scene";

import { ReportOutline, sectionLabel, type Directory } from "./report-outline";

function friendlyReport(key: string) {
  return key.replace(/\.pdf$/i, "").replace(/_/g, " ");
}
function columnUnit(header = ""): string {
  const matches = [
    ...header.matchAll(
      /(?<![\p{L}\d])((?:(?:nghìn|ngàn|triệu|tỷ|tỉ)\s+)*(?:VND|VNĐ|đồng|USD|EUR)|%)(?![\p{L}\d])/giu,
    ),
  ];
  if (matches.length !== 1) return "";
  const [match] = matches;
  const before = header.slice(0, match.index).trimEnd();
  const after = header.slice(match.index! + match[0].length).trim();
  // A date can follow a unit in a financial column, e.g. "Giá gốc VND 31/12/2025".
  if (
    after &&
    after !== ")" &&
    !/^(?:\d{1,2}[/-]){0,2}(?:19|20)\d{2}$/.test(after)
  )
    return "";
  // Never silently strip a divisor or an unrecognised numeric multiplier.
  if (
    /[\/×*]$/.test(before) ||
    (/\d$/.test(before) && !/\b(?:19|20)\d{2}$/.test(before))
  )
    return "";
  return match[0];
}

function valueText(value: unknown): string {
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  if (
    value &&
    typeof value === "object" &&
    "text" in value &&
    typeof value.text === "string"
  )
    return value.text;
  return "";
}
// Stack column groups vertically to keep whole numbers visible in a narrow reading pane.
function SourceRow({
  node,
  select,
}: {
  node: GraphNode;
  select: (id: string) => void;
}) {
  const { columns = [], row = [], cell_nodes = [] } = node.detail,
    active = cellColumn(node);
  const groups: number[][] = [];
  for (let i = 0; i < row.length; i += i === 0 ? 1 : 2)
    groups.push(i === 0 ? [0] : [i, i + 1].filter((k) => k < row.length));
  return (
    <div className="net-row">
      {groups.map((group) => (
        <table key={group[0]}>
          <thead>
            <tr>
              {group.map((k) => (
                <th key={k} scope="col">
                  {columns[k] || "Cột " + (k + 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {group.map((k) => (
                <td key={k} data-current={k === active}>
                  {cell_nodes[k] ? (
                    <button
                      aria-pressed={k === active}
                      onClick={() => select(cell_nodes[k]!)}
                    >
                      {row[k] || "—"}
                    </button>
                  ) : (
                    row[k] || "—"
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      ))}
    </div>
  );
}
export default function GraphExplorer() {
  const params = useSearchParams();
  const key = ["run", "document", "attempt", "filing"]
    .map((k) => params.get(k))
    .join("|");
  return <ReportGraph key={key} />;
}

function ReportGraph() {
  const params = useSearchParams();
  const session = params.get("session"),
    run = params.get("run"),
    doc = params.get("document"),
    attempt = params.get("attempt");
  const router = useRouter();
  const [reports, setReports] = useState<
    { filing: string; name: string; document?: string; attempt?: string }[]
  >([]);
  const filing =
    params.get("filing") ||
    (!run && !doc && reports.find((r) => !r.document)?.filing) ||
    "";
  const reportKey = (f: string, d?: string | null, t?: string | null) =>
    [f, d || "", t || ""].join("|");
  const currentKey = reportKey(filing, doc, attempt);
  const [filename, setFilename] = useState("");
  const [runData, setRunData] = useState<Run>();
  const [graph, setGraph] = useState<GraphData>();
  const [directory, setDirectory] = useState<Directory>();
  const [reportError, setError] = useState("");
  const [regionError, setRegionError] = useState<{
    key: string;
    message: string;
  }>();
  const visited = useRef(new Map<string, GraphData>());
  const [loadedKey, setLoadedKey] = useState("");
  const citation = params.get("citation");
  const scope =
    params.get("scope") || (run && citation !== null ? "region" : "report");
  const seed = params.get("root"),
    wanted = params.get("node"),
    section = params.get("section") || "";
  function address(
    view: string,
    group = "",
    root = "",
    node = "",
    ref: string | null = null,
  ) {
    const q = new URLSearchParams({ filing, scope: view });
    if (doc) q.set("document", doc);
    if (attempt) q.set("attempt", attempt);
    if (run) q.set("run", run);
    if (session) q.set("session", session);
    if (group) q.set("section", group);
    if (root) q.set("root", root);
    if (node) q.set("node", node);
    if (ref !== null) q.set("citation", ref);
    return "/graph?" + q;
  }
  const outlineHref = (group: string, node?: string) =>
    address(node ? "region" : "section", group, node);
  useEffect(() => {
    let alive = true;
    api<typeof reports>("/graph/reports")
      .then((rows) => {
        if (!alive) return;
        setReports(rows);
        if (!rows.length) setError("Chưa có báo cáo để khám phá.");
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    if (doc)
      api<{ filename: string }>("/documents/" + doc)
        .then((d) => {
          if (alive) setFilename(d.filename);
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    if (run)
      api<Run>("/runs/" + run)
        .then((r) => {
          if (alive) setRunData(r);
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    return () => {
      alive = false;
    };
  }, [doc, run]);
  // A menu link from a chat/PDF may carry only the run or document reference.
  // Resolve its pinned filing before requesting a directory.
  const resolved =
    runData?.result?.citations?.find((c) => c.report?.document === doc)
      ?.report ||
    runData?.result?.report ||
    reports.find((r) => doc && r.document === doc && r.attempt === attempt);
  const alias = resolved?.filing || runData?.result?.citations?.[0]?.filing;
  const unresolved =
    doc && !filing && reports.length > 0 && (!run || runData) && !alias;
  useEffect(() => {
    if (filing || !reports.length || (run && !runData) || unresolved) return;
    const q = new URLSearchParams({
      filing: alias || reports[0].filing,
      scope: "report",
    });
    if (resolved?.document && resolved.attempt) {
      q.set("document", resolved.document);
      q.set("attempt", resolved.attempt);
    }
    if (run) q.set("run", run);
    if (session) q.set("session", session);
    router.replace("/graph?" + q, { scroll: false });
  }, [
    filing,
    reports,
    run,
    runData,
    session,
    router,
    unresolved,
    resolved,
    alias,
  ]);
  const base = new URLSearchParams({ filing });
  if (doc && attempt) {
    base.set("document", doc);
    base.set("attempt", attempt);
  }
  const directoryKey = base.toString();
  useEffect(() => {
    let alive = true;
    if (filing)
      api<Directory>("/graph?scope=report&" + directoryKey)
        .then((data) => {
          if (alive) setDirectory(data);
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    return () => {
      alive = false;
    };
  }, [filing, directoryKey]);
  if (run && citation !== null) {
    base.set("run", run);
    base.set("citation", citation);
  }
  if (seed) base.set("node", seed);
  base.set("limit", seed ? "80" : "50");
  const queryKey = base.toString();
  useEffect(() => {
    if (!filing || scope !== "region") return;
    let alive = true;
    const cached = visited.current.get(queryKey);
    (cached ? Promise.resolve(cached) : api<GraphData>("/graph?" + queryKey))
      .then((g) => {
        if (alive) {
          if (visited.current.size >= 12)
            visited.current.delete(visited.current.keys().next().value!);
          visited.current.set(queryKey, g);
          setRegionError(undefined);
          setGraph(g);
          setLoadedKey(queryKey);
        }
      })
      .catch((e) => {
        if (alive) setRegionError({ key: queryKey, message: e.message });
      });
    return () => {
      alive = false;
    };
  }, [filing, queryKey, scope]);
  const error =
    reportError ||
    (unresolved
      ? "Chưa xác định được báo cáo của phiên tài liệu này."
      : scope === "region" && regionError?.key === queryKey
        ? regionError.message
        : "");
  const loading = scope === "region" && loadedKey !== queryKey && !error;
  const selected = wanted || graph?.selected || "";
  const n =
    scope === "region" && loadedKey === queryKey
      ? graph?.nodes.find((x) => x.node_id === selected)
      : undefined;
  const d = n?.detail,
    col = n ? cellColumn(n) : undefined;
  const block = d?.pointer?.match(/^\/blocks\/(\d+)/)?.[1];
  const entry = directory?.entries.find(
    (e) => e.page === d?.page && e.block === Number(block),
  );
  const group = entry?.section || section;
  function select(id: string) {
    const inScene = graph?.nodes.some((x) => x.node_id === id);
    router.push(
      address("region", group, inScene ? seed || "" : id, id, citation),
      { scroll: false },
    );
  }
  function around(id: string) {
    router.push(address("region", group, id, id, citation), { scroll: false });
  }
  const report = friendlyReport(
    filename ||
      reports.find(
        (r) => reportKey(r.filing, r.document, r.attempt) === currentKey,
      )?.name ||
      (doc ? "Báo cáo đính kèm" : filing),
  );
  const back = session
    ? "/chat?" + new URLSearchParams({ session, ...(run ? { run } : {}) })
    : doc
      ? "/evidence/" + doc + "?attempt=" + attempt
      : "/chat";
  const pdfParams = new URLSearchParams({
    ...(attempt ? { attempt } : {}),
    ...(session ? { session } : {}),
    ...(run ? { run } : {}),
    page: String(d?.page || 1),
  });
  if (n?.citation_match)
    pdfParams.set("citation", params.get("citation") || "0");
  const links =
    graph?.edges.filter(
      (e) => e.source === selected || e.target === selected,
    ) || [];
  const peers = [
    ...new Set(links.map((e) => (e.source === selected ? e.target : e.source))),
  ];
  const value =
    col !== undefined
      ? d?.row?.[col]
      : n?.kind === "source_fact"
        ? valueText(d?.value)
        : "";
  const unit =
    d?.unit?.trim() || (col !== undefined ? columnUnit(d?.columns?.[col]) : "");
  const title = n ? titleOf(n) : "";
  const cites = runData?.result?.citations || [];
  return (
    <main className="net-page">
      <header className="net-header">
        <div className="net-heading">
          <span className="net-logo">
            <Network size={23} />
          </span>
          <h1>Khám phá EF-EG</h1>
        </div>
        <div className="net-nav">
          <label>
            <FileText size={16} />
            <select
              aria-label="Báo cáo"
              value={currentKey}
              onChange={(e) => {
                const r = reports.find(
                  (r) =>
                    reportKey(r.filing, r.document, r.attempt) ===
                    e.target.value,
                );
                if (r)
                  router.push(
                    "/graph?" +
                      new URLSearchParams({
                        filing: r.filing,
                        scope: "report",
                        ...(r.document && r.attempt
                          ? { document: r.document, attempt: r.attempt }
                          : {}),
                      }),
                  );
              }}
            >
              {!reports.some(
                (r) =>
                  reportKey(r.filing, r.document, r.attempt) === currentKey,
              ) && <option value={currentKey}>{report}</option>}
              {reports.map((r) => {
                const k = reportKey(r.filing, r.document, r.attempt);
                return (
                  <option key={k} value={k}>
                    {friendlyReport(r.name)}
                    {r.document ? " · PDF" : ""}
                  </option>
                );
              })}
            </select>
            <ChevronDown size={14} />
          </label>
          <Link href={back}>
            <ArrowLeft size={16} />
            {doc && !session ? "Quay lại tài liệu" : "Quay lại hội thoại"}
          </Link>
        </div>
      </header>
      {error && (
        <p role="alert" className="net-error">
          {error}
          <button type="button" onClick={() => window.location.reload()}>
            Tải lại
          </button>
        </p>
      )}
      <nav className="report-path" aria-label="Vị trí trong báo cáo">
        <Link href={address("report")} scroll={false}>
          {report}
        </Link>
        {scope === "report" ? (
          <span>Toàn báo cáo</span>
        ) : (
          <>
            {group && (
              <Link href={outlineHref(group)} scroll={false}>
                {sectionLabel(group)}
              </Link>
            )}
            {scope === "region" && d?.page && group !== "Trang " + d.page && (
              <span>Trang {d.page}</span>
            )}
          </>
        )}
        {scope !== "report" && directory && (
          <select
            aria-label="Chuyển phần"
            value={group}
            onChange={(e) => router.push(outlineHref(e.target.value))}
          >
            <option value="" disabled>
              Chuyển phần…
            </option>
            {[...new Set(directory.entries.map((e) => e.section))].map((s) => (
              <option key={s} value={s}>
                {sectionLabel(s)}
              </option>
            ))}
          </select>
        )}
      </nav>
      {scope !== "region" ? (
        directory ? (
          <ReportOutline
            key={currentKey + section}
            directory={directory}
            report={report}
            section={scope === "section" ? section : ""}
            href={outlineHref}
          />
        ) : (
          <p className="net-wait" role="status">
            {error ? "Chưa mở được mục lục." : "Đang đọc mục lục…"}
          </p>
        )
      ) : (
        <div className="net-layout">
          {graph && graph.filing === filing && loadedKey === queryKey && n ? (
            <GraphScene
              key={graph.filing + (doc || "") + (attempt || "")}
              graph={graph}
              selected={selected}
              onSelect={(node) => select(node.node_id)}
              fromCitation={
                citation !== null && !!run && graph.link_level !== "document"
              }
            />
          ) : (
            <p className="net-wait" role="status">
              {error
                ? "Chưa mở được đồ thị."
                : loading
                  ? "Đang đọc đồ thị nguồn…"
                  : "Không tìm thấy nút trong vùng này."}
            </p>
          )}
          <aside
            className="net-reader"
            aria-label="Bằng chứng đang chọn"
            aria-busy={loading}
          >
            <div className="net-reader-title">
              <BookOpen size={19} />
              <h2>Bằng chứng nguồn</h2>
            </div>
            {n && d && (
              <>
                <div className="net-source-head" aria-live="polite">
                  <span className="net-kind">
                    {styles[n.kind].symbol} {styles[n.kind].name}
                  </span>
                  <p className="net-location">
                    {[report, d.title, d.page && "Trang " + d.page]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <h3>{title}</h3>
                  {value && (
                    <div className="net-value">
                      {value}
                      {unit && (
                        <>
                          {" "}
                          <small>{unit}</small>
                        </>
                      )}
                    </div>
                  )}
                  {(d.period || col !== undefined) && (
                    <p className="net-period">
                      {(col !== undefined && d.columns?.[col]) || d.period}
                    </p>
                  )}
                  {run && n.citation_match && (
                    <span className="net-match">
                      ✓ Khớp vị trí trích dẫn [
                      {Number(params.get("citation") || 0) + 1}]
                    </span>
                  )}
                  {run && graph?.link_level === "page" && (
                    <p>Trích dẫn xác định được trang nguồn.</p>
                  )}
                </div>
                {d.row ? (
                  <section>
                    <h4>Dòng trong bảng gốc</h4>
                    <SourceRow node={n} select={select} />
                  </section>
                ) : n.kind === "table" && d.columns ? (
                  <section>
                    <h4>Các dòng trong bảng</h4>
                    {d.table_rows ? (
                      <div className="report-rows">
                        {d.table_rows.map((row, i) => {
                          const cell = row.node;
                          return cell ? (
                            <button key={i} onClick={() => select(cell)}>
                              {row.label || "Dòng " + (i + 1)}
                              <ArrowUpRight size={14} />
                            </button>
                          ) : (
                            <p key={i}>{row.label}</p>
                          );
                        })}
                      </div>
                    ) : (
                      <button onClick={() => around(selected)}>
                        Mở các dòng của bảng
                      </button>
                    )}
                  </section>
                ) : (
                  valueText(d.value) && (
                    <section>
                      <h4>Đoạn trích</h4>
                      <blockquote>{valueText(d.value)}</blockquote>
                    </section>
                  )
                )}
                <div className="net-actions">
                  {doc && d.page && (
                    <Link href={"/evidence/" + doc + "?" + pdfParams}>
                      <FileText size={16} />
                      Mở PDF · trang {d.page}
                      <ArrowUpRight size={16} />
                    </Link>
                  )}
                  <button onClick={() => around(selected)} disabled={loading}>
                    <GitBranch size={16} />
                    {loading ? "Đang tải…" : "Mở rộng quanh nút"}
                  </button>
                </div>
                {cites.length > 1 && filing === params.get("filing") && (
                  <section>
                    <h4>Trích dẫn trong câu trả lời</h4>
                    <div className="net-citations">
                      {cites.map((c, i) => {
                        if (c.filing !== filing) return null;
                        const href = address("region", "", "", "", String(i));
                        return (
                          <Link
                            key={i}
                            aria-current={
                              n.citation_match &&
                              Number(params.get("citation") || 0) === i
                                ? "true"
                                : undefined
                            }
                            href={href}
                            scroll={false}
                          >
                            [{i + 1}] Trang {c.page}
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                )}
                {peers.length > 0 && (
                  <section>
                    <h4>
                      Nút nối trực tiếp <span>{peers.length}</span>
                    </h4>
                    <div className="net-peers">
                      {peers.map((id) => {
                        const peer = graph!.nodes.find(
                          (x) => x.node_id === id,
                        )!;
                        const c = cellColumn(peer);
                        return (
                          <button key={id} onClick={() => select(id)}>
                            <span style={{ color: styles[peer.kind].color }}>
                              {styles[peer.kind].symbol}
                            </span>
                            {peer.kind === "table"
                              ? tableName(peer.detail.title)
                              : titleOf(peer)}
                            {c !== undefined
                              ? " · " +
                                (peer.detail.columns?.[c] || "") +
                                " · " +
                                (peer.detail.row?.[c] || "—")
                              : ""}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
                <details className="net-tech">
                  <summary>Chi tiết kỹ thuật</summary>
                  <dl>
                    {Object.entries({
                      Filing: filing,
                      "Node ID": selected,
                      "JSON pointer": d.pointer,
                      ...(n.kind === "anchor" && "anchor" in n
                        ? { Anchor: JSON.stringify(n.anchor) }
                        : {}),
                    }).map(
                      ([key, val]) =>
                        val && (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>{val}</dd>
                          </div>
                        ),
                    )}
                  </dl>
                </details>
                <details className="net-tech">
                  <summary>Chọn nút bằng bàn phím</summary>
                  <div className="net-peers">
                    {graph!.nodes.map((v) => (
                      <button key={v.node_id} onClick={() => select(v.node_id)}>
                        {styles[v.kind].name} · {titleOf(v)}{" "}
                        {v.detail.pointer?.match(/\/rows\/(\d+\/\d+)$/)?.[1]}
                      </button>
                    ))}
                  </div>
                </details>
              </>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
