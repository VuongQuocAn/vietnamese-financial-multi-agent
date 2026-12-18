"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { WorkspaceLink as Link } from "@/components/account";
import {
  Aperture,
  ArrowLeft,
  ChevronRight,
  Crosshair,
  Expand,
  Focus,
  GitFork,
  Layers3,
  List,
  Maximize,
  MessageCircle,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  X,
} from "lucide-react";
import { useAccount } from "./account";
import { api, graphLink } from "@/lib/api";
import {
  count,
  kinds,
  lineage,
  sectionName,
  summarize,
  type CloudNode,
  type Kind,
  type Pin,
  type Model,
} from "@/lib/cloud";
import {
  Evidence,
  NodeList,
  Proofs,
  ReportInfo,
  SearchBox,
  origin,
  symbol,
} from "./cloud-inspector";
import { GraphScene, type Command } from "./graph-scene";
import { pinParams, useCloud } from "./use-cloud";

const empty: Model = { nodes: [], edges: [] };
const labels = {
  universe: "Toàn kho",
  company: "Doanh nghiệp",
  report: "Cấu trúc báo cáo",
  evidence: "Bằng chứng",
  search: "Tìm kiếm",
};
const fields = [
  "filing",
  "document",
  "attempt",
  "snapshot_id",
  "document_id",
  "cursor",
  "node",
  "depth",
  "page",
  "section",
  "company",
  "limit",
  "edge_limit",
];
function tool(
  title: string,
  icon: ReactNode,
  action: () => void,
  active?: boolean,
) {
  return (
    <button
      key={title}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={action}
    >
      {icon}
    </button>
  );
}
function buildQuery(url: URLSearchParams) {
  const scope = url.get("scope");
  const view =
    scope === "company"
      ? "company"
      : scope === "universe"
        ? "universe"
        : scope === "evidence" ||
            scope === "region" ||
            (!scope && url.has("citation"))
          ? "evidence"
          : url.has("filing")
            ? "report"
            : "universe";
  const q = new URLSearchParams({ scope: view });
  for (const key of fields) {
    if (view === "universe" && !["limit", "cursor"].includes(key)) continue;
    const value = url.get(key);
    if (value) q.set(key, value);
  }
  if (view === "evidence") {
    if (!q.has("node") && url.get("root")) q.set("node", url.get("root")!);
    if (url.has("citation") && url.get("run")) {
      q.set("citation", url.get("citation")!);
      q.set("run", url.get("run")!);
    }
  }
  return q;
}
export default function GraphExplorer() {
  const params = useSearchParams();
  const q = buildQuery(new URLSearchParams(params.toString()));
  const { mode: account, reducedMotion, openLogin, publicOnly } = useAccount();
  const requested = params.get("library");
  const library =
    account === "local"
      ? ""
      : account === "guest"
        ? "public"
        : requested === "personal" || requested === "public"
          ? requested
          : "all";
  if (library) q.set("library", library);
  const key = q.toString(),
    session = params.get("session") || "",
    runId = params.get("run") || "";
  const { entry, previous, error, refresh } = useCloud(key, runId, session);
  const data = entry?.data,
    run = entry?.run;
  const scene = entry?.data || (!library ? previous?.data : undefined);
  const [mode, panel] = useState<"open" | "closed" | "list">("open");
  const [quality, qualitySet] = useState(-1);
  const [movement, animate] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const motion = movement && !reducedMotion;
  const [spin, rotate] = useState(false);
  const [preparing, prepare] = useState("");
  const [notice, tell] = useState("");
  const [settings, showSettings] = useState(false);
  const [legend, showLegend] = useState(false);
  const [enabled, enable] = useState(true);
  const [step, replay] = useState(-1);
  const [paused, pause] = useState(false);
  const [command, send] = useState<{ action: Command }>();
  const [checked, check] = useState<string[]>([]);
  const root = useRef<HTMLElement>(null);
  const [full, maximize] = useState(false);
  const [fallback, fail] = useState(false);
  const [picking, selectRuntime] = useState("");
  const [filter, narrow] = useState("");
  const [viewed, view] = useState("");
  const company = scene?.scope === "company",
    report = scene?.scope === "report",
    evidence = scene?.scope === "evidence";
  const current = scene?.report;
  const pin = current?.pin;
  const selectedId =
    params.get("inspect") ||
    scene?.selected ||
    (company ? scene?.nodes[0]?.id : "") ||
    "";
  const involved = useMemo(
    () =>
      lineage(scene?.citation_map || {}, entry?.run?.reading?.sections || []),
    [scene, entry?.run],
  );
  const overlay = enabled ? involved : empty;
  const order = useMemo(
    () => [
      ...new Set(Object.values(scene?.citation_map || {})),
      ...overlay.nodes.map((n) => n.id),
    ],
    [scene, overlay],
  );
  const model = useMemo(() => {
    if (!scene) return;
    const summary = summarize(scene);
    if (scene.scope !== "company" || checked.length === 0) return summary;
    const ids = new Set(
      summary.nodes
        .filter(
          (n) => n.kind === "company" || checked.includes(n.parent || n.id),
        )
        .map((n) => n.id),
    );
    return {
      ...summary,
      nodes: summary.nodes.filter((n) => ids.has(n.id)),
      edges: summary.edges.filter((e) => ids.has(e.target)),
    };
  }, [scene, checked]);
  const selected = model?.nodes.find((n) => n.id === selectedId);
  const active = order[step] || picking || selected?.id || "";
  const path = params.has("citation") && evidence;
  const cursor = Number(q.get("cursor") || 0);
  const [fullPage, setFullPage] = useState(false);
  const allKinds = Array.from(
    new Set(model?.nodes.map((n) => n.group || n.kind)),
  );
  const legendText = evidence
    ? "Cạnh gốc EF-EG"
    : "Đường nối biểu thị quan hệ chứa";
  const title = current?.label || model?.nodes[0]?.ticker;
  const parent = evidence ? "report" : report ? "company" : "universe";
  const hasScene = !fallback && !!model?.nodes.length;
  const autoList = fallback && !selected && !current;
  const list = mode === "list" || (autoList && mode === "open");
  const showPanel = list || (mode === "open" && !!(selected || current));
  const chat = new URLSearchParams();
  if (session || run?.session) chat.set("session", session || run!.session);
  if (runId) chat.set("run", runId);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullPage(false);
    };
    window.addEventListener("keydown", escape);
    const change = () => maximize(!!document.fullscreenElement);
    const back = () => {
      panel("open");
      check([]);
      replay(-1);
      selectRuntime("");
      view("");
      narrow("");
    };
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const toggle = () => animate(!reduce.matches);
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("popstate", back);
    reduce.addEventListener("change", toggle);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("popstate", back);
      reduce.removeEventListener("change", toggle);
    };
  }, []);
  useEffect(() => {
    if (step < 0 || paused) return;
    const t = setTimeout(
      () => replay(step + 1 < order.length ? step + 1 : -1),
      1450,
    );
    return () => clearTimeout(t);
  }, [step, paused, order.length]);

  function push(next: URLSearchParams, retain = false) {
    if (library && !next.has("library")) next.set("library", library);
    if (session) next.set("session", session);
    if (runId) next.set("run", runId);
    if (publicOnly) next.set("guest", "1");
    window.history.pushState(null, "", "/graph?" + next);
    panel("open");
    setFactPage(0);
    narrow("");
    view("");
    showSettings(false);
    replay(-1);
    selectRuntime("");
    if (!retain) check([]);
  }
  function go(scope: string, source?: Pin, extra: Record<string, string> = {}) {
    const next = pinParams(source);
    next.set("scope", scope);
    for (const [k, v] of Object.entries(extra)) if (v) next.set(k, v);
    push(next);
  }
  function adjust(changes: Record<string, string>) {
    const next = new URLSearchParams(q);
    next.delete("cursor");
    for (const [k, v] of Object.entries(changes))
      if (v) next.set(k, v);
      else next.delete(k);
    push(next);
  }
  async function prepareReport(document: string, attempt: string) {
    prepare(document);
    tell("");
    try {
      await api("/reports/" + document + "/" + attempt + "/graph", {
        method: "POST",
      });
      refresh();
    } catch {
      tell("Chưa thể lập chỉ mục. Kiểm tra kết quả xử lý trong Tài liệu.");
    } finally {
      prepare("");
    }
  }
  function back() {
    if (parent === "company" && current?.company)
      go("company", undefined, { company: current.company });
    else if (parent === "report" && pin) go("report", pin);
    else go("universe");
  }
  function open(id: string) {
    if (pin)
      go("evidence", pin, {
        node: id,
        citation: path ? q.get("citation") || "" : "",
      });
  }
  function choose(n: CloudNode) {
    if (n.refs) {
      panel("open");
      selectRuntime(n.id);
      replay(-1);
      const chain =
        root.current?.querySelector<HTMLDetailsElement>(".cg-chain");
      if (chain) {
        chain.open = true;
        chain.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (n.kind === "company") {
      if (company) {
        panel("open");
        send({ action: "cluster" });
        return;
      }
      go("company", undefined, { company: n.company! });
      return;
    }
    if (n.kind === "group" || n.kind === "report") {
      if (n.group === "source_fact") {
        const next = pinParams(n.pin);
        next.set("scope", "report");
        push(next);
        view("source_fact");
      } else {
        go("report", n.pin);
        view(n.group || "");
      }
      return;
    }
    if (n.kind === "section") {
      go("report", pin, { section: n.section! });
      return;
    }
    if (n.pin) go("evidence", n.pin, { node: n.id });
    else open(n.id);
  }
  function inspect(n: CloudNode) {
    if (!company && n.kind === "report") {
      const next = new URLSearchParams(q);
      next.set("inspect", n.id);
      push(next, true);
      send({ action: "focus" });
    } else choose(n);
  }
  function cite(i: number) {
    if (run) {
      const link = graphLink(run.session, run, i);
      push(new URLSearchParams(link.slice(link.indexOf("?") + 1)));
    }
  }
  const [factPage, setFactPage] = useState(0);
  const groupSearch = pinParams(pin);
  if (library) groupSearch.set("library", library);
  groupSearch.set("kind", "source_fact");
  groupSearch.set("cursor", String(factPage));
  for (const name of ["section", "page"])
    if (q.has(name)) groupSearch.set(name, q.get(name)!);
  groupSearch.set("scope", "search");
  groupSearch.set("q", filter);
  const facts = useCloud(
    report && viewed === "source_fact" ? groupSearch.toString() : "",
  );
  const directory = (
    viewed === "source_fact" ? facts.entry?.data.nodes || [] : data?.nodes || []
  ).filter(
    (n) =>
      (!viewed || n.kind === viewed) &&
      (!filter ||
        viewed === "source_fact" ||
        n.label.toLowerCase().includes(filter.toLowerCase())),
  );
  const action = (name: Command) => () => send({ action: name });
  const legendKinds: Kind[] = Array.from(
    new Set([...allKinds, ...overlay.nodes.map((n) => n.kind)]),
  );
  const companyList = data?.nodes.filter((n) => n.kind === "report") || [];
  return (
    <main
      className={"cg-root" + (fullPage ? " cg-max" : "")}
      ref={root}
      data-scope={data?.scope}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          showSettings(false);
          showLegend(false);
        }
      }}
    >
      <div className="cg-top">
        <nav aria-label="Phạm vi đồ thị">
          {library && (
            <select
              className="cg-library"
              aria-label="Phạm vi tài liệu"
              value={library}
              onChange={(e) => {
                if (account === "guest" && e.target.value === "personal")
                  return openLogin();
                push(
                  new URLSearchParams({
                    scope: "universe",
                    library: e.target.value,
                  }),
                );
              }}
            >
              {account === "user" && (
                <option value="all">Tất cả</option>
              )}
              <option value="public">Công khai</option>
              <option value="personal">Cá nhân</option>
            </select>
          )}
          {model && model.scope !== "universe" &&
            tool("Lên một cấp", <ArrowLeft />, back)}
          <button
            aria-label="Toàn kho"
            title="Toàn kho"
            onClick={() => go("universe")}
          >
            <Aperture />
            <span>Toàn kho</span>
          </button>
          {(company || current) && (
            <>
              <ChevronRight />
              <button
                onClick={() =>
                  go("company", undefined, {
                    company: (current || model!.nodes[0]).company!,
                  })
                }
              >
                {current?.ticker || title || "Doanh nghiệp"}
              </button>
            </>
          )}
          {current && (
            <>
              <ChevronRight />
              <button onClick={() => go("report", pin)}>
                {current.year} · {origin(current)}
              </button>
            </>
          )}
          {evidence && (
            <>
              <ChevronRight />
              <b>Tr. {selected?.page || "—"}</b>
            </>
          )}
        </nav>
        <SearchBox key={library} library={library} select={choose} pin={pin} />
        <div className="cg-top-tools">
          {tool(
            "Danh sách nút",
            <List />,
            () => panel(list ? (autoList ? "closed" : "open") : "list"),
            list,
          )}
          {tool(
            "Tùy chỉnh hiển thị",
            <Settings2 />,
            () => showSettings(!settings),
            settings,
          )}
          <Link href={"/chat?" + chat} aria-label="Quay lại hội thoại">
            <MessageCircle />
            <span>Hội thoại</span>
          </Link>
        </div>
        {settings && (
          <section className="cg-pop settings">
            <header>
              Hiển thị{tool("Đóng cài đặt", <X />, () => showSettings(false))}
            </header>
            <label>
              Chất lượng
              <select
                value={quality}
                onChange={(e) => qualitySet(+e.target.value)}
              >
                {["Tự động", "Tiết kiệm", "Cân bằng", "Cao"].map((s, i) => (
                  <option key={s} value={i - 1}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Chuyển động
              <input
                type="checkbox"
                checked={motion}
                disabled={reducedMotion}
                onChange={() => animate(!motion)}
              />
            </label>
            <label>
              Tự xoay khi chưa chọn
              <input
                type="checkbox"
                disabled={!motion}
                checked={spin}
                onChange={() => rotate(!spin)}
              />
            </label>
            <button onClick={refresh}>
              <RefreshCw />
              Cập nhật dữ liệu
            </button>
          </section>
        )}
      </div>
      <div className="cg-work">
        <section className="cg-stage">
          <div className="cg-heading">
            <div>
              <i />
              EF-EG · {labels[model?.scope || "universe"]}
            </div>
            <h1>
              {company
                ? model?.nodes[0]?.name
                : current?.label || "Đám mây bằng chứng"}
            </h1>
            {model && (
              <p>
                {model.scope === "universe" && (
                  <>
                    {" "}
                    {model.nodes.filter((n) => n.kind === "company").length} DN
                    ·{" "}
                  </>
                )}
                {model.reports != null && (
                  <>
                    {model.reports} báo cáo · {model.snapshots} phiên ·{" "}
                  </>
                )}
                {model.indexing ? (
                  "Đang đếm nút và cạnh…"
                ) : (
                  <>
                    {count(model.total_nodes)} nút gốc ·{" "}
                    {count(model.total_edges)} cạnh gốc
                  </>
                )}
              </p>
            )}
          </div>
          <div className="cg-viewport" inert={!entry}>
            {model && model.nodes.length > 0 && (
              <GraphScene
                data={model}
                selected={active}
                onSelect={inspect}
                onFallback={fail}
                quality={quality}
                motion={motion}
                spin={spin && motion}
                overlay={overlay}
                command={command}
              />
            )}
          </div>
          {!!model?.indexing && (
            <div role="status" className="cg-note">
              Đang tổng hợp {model.indexing} báo cáo · Số liệu tạm thời
            </div>
          )}
          {!!model?.pending?.length && (
            <button className="cg-note" onClick={() => panel("list")}>
              {model.pending_count || model.pending.length} tài liệu cần chú ý
            </button>
          )}
          {!entry && (
            <div className="cg-error" role="status">
              {error || "Đang tải dữ liệu…"}
              {error && (
                <>
                  <button onClick={refresh}>Thử lại</button>
                  <button onClick={() => go("universe")}>Về toàn kho</button>
                </>
              )}
            </div>
          )}
          {entry && !model?.nodes.length && (
            <div className="cg-error">
              {library === "personal" && model?.scope === "universe"
                ? "Chưa có tài liệu cá nhân sẵn sàng."
                : "Không có dữ liệu trong vùng này."}
              <button onClick={back}>Quay lại</button>
            </div>
          )}
          <div className="cg-tools" hidden={!hasScene && !full && !fullPage}>
            {hasScene && (
              <>
                {tool("Phóng to", <Plus />, action("in"))}
                {tool("Thu nhỏ", <Minus />, action("out"))}
                {tool("Vừa khung", <Expand />, action("fit"))}
                {tool("Đặt lại góc nhìn", <RotateCcw />, action("reset"))}
                {selected && tool("Tập trung nút", <Crosshair />, action("focus"))}
                {selected && tool("Vừa cụm", <Focus />, action("cluster"))}
                {!reducedMotion &&
                  tool(
                    motion ? "Dừng chuyển động" : "Bật chuyển động",
                    motion ? <Pause /> : <Play />,
                    () => animate(!motion),
                  )}
              </>
            )}
            {tool(
              full || fullPage ? "Thoát toàn màn hình" : "Toàn màn hình",
              <Maximize />,
              () => {
                if (full) void document.exitFullscreen();
                else if (
                  fullPage ||
                  !document.querySelector(".cg-root")?.requestFullscreen
                )
                  setFullPage(!fullPage);
                else
                  void document
                    .querySelector(".cg-root")!
                    .requestFullscreen()
                    .catch(() => setFullPage(true));
              },
            )}
          </div>
          {path && run && !fallback && (
            <div className="cg-toggle">
              {involved.nodes.length > 0 && (
                <>
                  <button
                    aria-pressed={enabled}
                    onClick={() => {
                      enable(!enabled);
                      replay(-1);
                      selectRuntime("");
                    }}
                  >
                    <GitFork />
                    Đường lập luận
                  </button>
                  {enabled && (
                    <button
                      aria-label={
                        step < 0
                          ? "Phát lại đường lập luận"
                          : paused
                            ? "Tiếp tục"
                            : "Tạm dừng"
                      }
                      onClick={() => {
                        if (step < 0) replay(0);
                        pause(step >= 0 && !paused);
                        panel("open");
                      }}
                    >
                      {step < 0 || paused ? <Play /> : <Pause />}
                      {step < 0 ? "Phát lại" : step + 1 + " / " + order.length}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {model && (
            <div className="cg-footer">
              <div className="cg-legend">
                <button
                  onClick={() => showLegend(!legend)}
                  aria-expanded={legend}
                >
                  <Layers3 />
                  Chú giải
                </button>
                {legendKinds
                  .filter(
                    (kind) =>
                      !overlay.nodes.length ||
                      ["proof", "claim", "anchor"].includes(kind),
                  )
                  .map((kind) => (
                    <span key={kind}>
                      {symbol({ kind, id: "", label: "" })}
                      {kinds[kind]}
                    </span>
                  ))}
              </div>
              <div className="cg-stats">
                <span>
                  {model.nodes.length} nút · {model.edges.length} cạnh{" "}
                  {evidence ? "EF-EG" : "phân cấp"}
                  {overlay.nodes.length
                    ? " + " + overlay.nodes.length + " lập luận"
                    : ""}
                </span>
                {model.truncated && <b>Rút gọn</b>}
                {cursor > 0 && (
                  <button onClick={() => adjust({ cursor: "" })}>Về đầu</button>
                )}
                {model.next != null && (
                  <button
                    onClick={() => adjust({ cursor: String(model.next) })}
                  >
                    Xem tiếp
                  </button>
                )}
              </div>
              <small>
                {model.scope === "universe"
                  ? "Chọn mã doanh nghiệp để xem báo cáo"
                  : legendText + " · Hạt mờ chỉ trang trí"}
              </small>
              <small>
                {!fallback && (
                  <>
                    <Orbit /> Kéo để xoay · Kéo phải để dịch · Cuộn để thu phóng
                  </>
                )}
              </small>
            </div>
          )}
          {legend && (
            <div className="cg-pop cg-key">
              <header>
                Chú giải{tool("Đóng chú giải", <X />, () => showLegend(false))}
              </header>
              {legendKinds.map((kind) => (
                <p key={kind}>
                  {symbol({ kind, id: "", label: "" })}
                  {kinds[kind]}
                  {(company || !current) &&
                  ["source_fact", "table", "text"].includes(kind)
                    ? " · tổng hợp"
                    : ""}
                </p>
              ))}
              {overlay.nodes.length > 0 && (
                <p>
                  Cam · toán hạng và phép tính. Hồng · nguồn và kết luận. Không
                  phải cạnh EF-EG.
                </p>
              )}
              <p>
                {legendText}. Hạt mờ và ánh sáng chỉ trang trí. Kích thước phân
                biệt loại nút, không phản ánh giá trị hay độ tin cậy.
              </p>
              <p>Kéo để xoay, kéo hai ngón để dịch hoặc chụm để thu nhỏ.</p>
            </div>
          )}
          {mode === "closed" && (current || selected) && (
            <button className="cg-show" onClick={() => panel("open")}>
              <List />
              Chi tiết
            </button>
          )}
        </section>
        {showPanel && data && (
          <aside className="cg-panel" key={key + mode}>
            <header>
              <strong>
                {list
                  ? "Danh sách nút"
                  : selected
                    ? kinds[selected.kind]
                    : labels[data.scope]}
              </strong>
              {tool("Đóng chi tiết", <X />, () => panel("closed"))}
            </header>
            <div className="cg-scroll">
              {list ? (
                <>
                  {fallback && <p>Chọn từ danh sách để mở dữ liệu.</p>}
                  {notice && <p role="alert">{notice}</p>}
                  {!!data.pending_count &&
                    data.pending_count > (data.pending?.length || 0) && (
                      <p>
                        Chỉ hiện 128 tài liệu đầu tiên. Mở Tài liệu để xem toàn
                        bộ.
                      </p>
                    )}
                  {data.pending?.map((p) => (
                    <div key={p.document}>
                      {p.label} ·{" "}
                      {(
                        {
                          unindexed: "Chờ lập chỉ mục",
                          failed: "Xử lý lỗi",
                          processing: "Đang xử lý",
                          paused: "Đã tạm dừng",
                          indexing: "Đang lập chỉ mục",
                          needs_confirmation: "Cần xác nhận thông tin",
                          needs_metadata: "Cần bổ sung thông tin",
                          interrupted: "Đã gián đoạn",
                          partial: "Đã xử lý một phần",
                          cancelled: "Đã huỷ",
                          queued: "Đang chờ",
                          uploaded: "Đã tải lên",
                        } as Record<string, string>
                      )[p.status] || p.status}
                      {(account === "local" || p.scope === "personal") &&
                      p.attempt &&
                      p.status === "unindexed" ? (
                        <button
                          disabled={!!preparing}
                          onClick={() => prepareReport(p.document, p.attempt!)}
                        >
                          {preparing === p.document
                            ? "Đang chuẩn bị…"
                            : "Chuẩn bị đồ thị"}
                        </button>
                      ) : (
                        <Link href={`/documents/${p.document}`}> · Xem tiến độ</Link>
                      )}
                    </div>
                  ))}
                  <input
                    placeholder="Lọc danh sách…"
                    aria-label="Lọc danh sách"
                    value={filter}
                    onChange={(e) => {
                      narrow(e.target.value);
                      setFactPage(0);
                    }}
                  />
                  <NodeList nodes={directory} select={choose} />
                </>
              ) : company ? (
                <>
                  <h3>{model?.nodes[0]?.name}</h3>
                  <p>Chọn nhiều bản để giới hạn cụm. Bấm tên để mở cấu trúc.</p>
                  {checked.length > 0 && (
                    <button onClick={() => check([])}>Hiện tất cả</button>
                  )}
                  {companyList.map((n) => (
                    <div className="cg-choice" key={n.id}>
                      <input
                        type="checkbox"
                        aria-label={"Chọn " + n.label + " " + origin(n)}
                        checked={checked.includes(n.id)}
                        onChange={(e) =>
                          check(
                            e.target.checked
                              ? [...checked, n.id]
                              : checked.filter((id) => id !== n.id),
                          )
                        }
                      />
                      <NodeList nodes={[n]} select={choose} />
                    </div>
                  ))}
                </>
              ) : report && current ? (
                <>
                  <ReportInfo n={current} />
                  <div className="cg-filters">
                    <select
                      aria-label="Phần báo cáo"
                      value={q.get("section") || ""}
                      onChange={(e) =>
                        adjust({ section: e.target.value, page: "" })
                      }
                    >
                      <option value="">Mọi phần</option>
                      {data.sections?.map((s) => (
                        <option key={s} value={s}>
                          {sectionName(s)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Trang OCR"
                      value={q.get("page") || ""}
                      onChange={(e) =>
                        adjust({ page: e.target.value, section: "" })
                      }
                    >
                      <option value="">Mọi trang</option>
                      {data.pages?.map((p) => (
                        <option key={p} value={p}>
                          Trang {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="cg-actions">
                    {[
                      ["", "Tất cả"],
                      ["table", "Bảng"],
                      ["text", "Văn bản"],
                      ["source_fact", "Dữ kiện"],
                    ].map(([k, v]) => (
                      <button
                        key={k}
                        aria-pressed={viewed === k}
                        onClick={() => {
                          view(k);
                          narrow("");
                          setFactPage(0);
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <input
                    value={filter}
                    placeholder={
                      viewed === "source_fact"
                        ? "Nhập chỉ tiêu trong báo cáo…"
                        : "Lọc mục đang hiển thị…"
                    }
                    aria-label="Lọc mục"
                    onChange={(e) => {
                      narrow(e.target.value);
                      setFactPage(0);
                    }}
                  />
                  <NodeList nodes={directory} select={choose} />
                  {viewed === "source_fact" && (
                    <div className="cg-actions">
                      {facts.error ||
                        (!facts.entry
                          ? "Đang tìm…"
                          : count(facts.entry.data.total) + " dữ kiện")}
                      {factPage > 0 && (
                        <button onClick={() => setFactPage(0)}>Về đầu</button>
                      )}
                      {facts.entry?.data.next != null && (
                        <button
                          onClick={() => setFactPage(facts.entry!.data.next!)}
                        >
                          Tiếp theo
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : evidence && selected ? (
                <>
                  {run && (
                    <div className="cg-actions">
                      {run.result?.citations.map((c, i) => (
                        <button
                          key={i}
                          aria-pressed={q.get("citation") === String(i)}
                          onClick={() => cite(i)}
                        >
                          Nguồn [{i + 1}] · tr. {c.page}
                        </button>
                      ))}
                    </div>
                  )}
                  {overlay.nodes.length > 0 && (
                    <details className="cg-chain">
                      <summary>Xem phép tính và kết luận</summary>
                      <Proofs nodes={overlay.nodes} cite={cite} step={active} />
                    </details>
                  )}
                  <Evidence
                    n={selected}
                    data={data}
                    open={open}
                    expand={
                      q.get("depth") === "3"
                        ? undefined
                        : () =>
                            adjust({
                              depth: "3",
                              limit: "180",
                              edge_limit: "720",
                            })
                    }
                  />
                </>
              ) : selected ? (
                <>
                  <ReportInfo n={selected} />
                  <button
                    className="cg-primary"
                    onClick={() => choose(selected)}
                  >
                    Mở báo cáo
                  </button>
                </>
              ) : null}
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}
