"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  X,
  Play,
  Pause,
  RotateCcw,
  StepForward,
  StepBack,
  Plus,
  Minus,
  Scan,
  LocateFixed,
  Maximize2,
  Minimize2,
  GitFork,
  Database,
  MessageCircleQuestion,
  Layers,
  FileSearch,
  ChevronDown,
} from "lucide-react";
import { Mark, ThemeButton } from "./navigation";
import { AgentIcon } from "./agent-icon";
import { Equation, type Explore } from "./answer";
import { CitationLink } from "./citation-preview";
import {
  agents,
  agentState,
  snapshot,
  type Agent,
  type Phase,
} from "@/lib/agent-state";
import { diagram, type Station } from "@/lib/diagram";
import { stateLabel, type FlowEvent, type Run } from "@/lib/api";
import { publicText } from "@/lib/reading";

const phases = {
  idle: "Chưa ghi nhận",
  active: "Đang xử lý",
  review: "Đã ghi nhận",
  recovery: "Xử lý bổ sung",
  success: "Hoàn tất",
  transfer: "Chuyển bước",
  error: "Không đạt",
};
const phaseLabel = (phase: Phase, replay: boolean) =>
  replay && phase === "active" ? "Đã bắt đầu" : phases[phase];

const eventLabel = (e: FlowEvent) =>
  (agents.find(([id]) => id === e.stage)?.[1] ||
    { conversation: "Câu hỏi", recovery: "Bổ sung" }[e.stage] ||
    "Xử lý") +
  " · " +
  ({ start: "Bắt đầu", end: "Kết thúc", error: "Có lỗi" }[e.phase] ||
    "Cập nhật");
function Emblem({ node }: { node: Station }) {
  const Icon =
    node.key === "question"
      ? MessageCircleQuestion
      : node.key === "data"
        ? Database
        : node.key === "recovery"
          ? RotateCcw
          : node.eo
            ? FileSearch
            : Layers;
  return node.agent ? (
    <AgentIcon agent={node.agent} phase={node.phase} size={66} />
  ) : (
    <span className="symbol">
      <Icon size={30} strokeWidth={1.7} />
    </span>
  );
}

type Trace = ReturnType<typeof snapshot>;
function Inspection({
  node,
  trace,
  run,
  done,
  replay,
  onOpen,
  stream,
  seek,
}: {
  node: Station;
  trace: Trace;
  run: Run;
  done: boolean;
  replay: boolean;
  onOpen: (n: number) => void;
  stream: FlowEvent[];
  seek?: (i: number) => void;
}) {
  const { last, scope, obligations, outputs, rounds, retrieved } = trace;
  const scoped = node.eo
    ? [node.eo]
    : ["final", "coordinator", "branches", "data"].includes(node.key) ||
        !scope.length
      ? obligations
      : obligations.filter((o) => scope.includes(o.id));
  const sections =
    run.reading?.sections.filter((s) => {
      if (node.eo && node.eo.id !== s.id) return false;
      if (done) return true;
      const eo = scoped.find((o) => o.id === s.id);
      return (
        !!s.claims.length &&
        s.claims.every((c) =>
          eo?.verified_claims?.some(
            (v) =>
              v.answer === c.answer &&
              c.citations.length &&
              c.citations.every((n) => {
                const ref = run.result?.citations?.[n - 1];
                return (
                  ref &&
                  v.citations?.some(
                    (x) =>
                      x.document_id === ref.document_id &&
                      x.snapshot_id === ref.snapshot_id &&
                      x.page === ref.page &&
                      x.pointer === ref.pointer &&
                      x.page_sha256 === ref.page_sha256,
                  )
                );
              }),
          ),
        )
      );
    }) ?? [];
  const data = node.key === "data" || node.key === "evidence";
  const sourceIds = [
    ...new Set(sections.flatMap((s) => s.claims.flatMap((c) => c.citations))),
  ];
  const hit = stream.findLast(
    (e) => e.stage === (node.key === "question" ? "conversation" : node.key),
  );
  const verdict = (hit?.verdict as { status?: string })?.status;
  const caption =
    node.key === "final" && done
      ? stateLabel(run.result?.status || run.state)
      : verdict === "supported"
        ? "Đủ căn cứ cho bước này"
        : node.phase === "idle" && done
          ? "Không có sự kiện"
          : phaseLabel(node.phase, replay);
  const tools = stream.filter(
    (e) => e.stage === "calculator" && e.phase === "end",
  ).length;
  return (
    <div className="inspection" key={node.key + ":" + scope.join("-")}>
      <div className="inspect-title">
        <Emblem node={node} />
        <div>
          <strong>{node.label}</strong>
          <span>{caption}</span>
        </div>
      </div>
      <div className="inspect-body" tabIndex={0}>
        {node.key === "question" && (
          <p>{publicText(run.question, "Câu hỏi về báo cáo")}</p>
        )}
        {node.key === "coordinator" && (
          <p>
            {obligations.length
              ? obligations.length +
                " yêu cầu cần đối chiếu" +
                (outputs.length ? " · " + outputs.length + " đầu ra" : "")
              : "Chưa ghi nhận kế hoạch xử lý."}
          </p>
        )}
        {data && (
          <p>
            {retrieved
              ? retrieved + " mục tìm được trong kho bằng chứng"
              : "Chưa ghi nhận dữ liệu truy xuất."}
          </p>
        )}
        {node.key === "calculator" && (
          <p>
            {hit?.phase === "start"
              ? "Đang kiểm tra toán hạng và thực hiện phép tính."
              : tools + " lần có kết quả tính toán."}{" "}
            {!done && "Chỉ công bố số liệu sau khi xác minh."}
          </p>
        )}
        {node.key === "reasoning" && (
          <p>
            Đối chiếu dữ kiện với từng yêu cầu trước khi chuyển sang xác minh.
          </p>
        )}
        {node.key === "verifier" && (
          <p>
            {node.phase === "error"
              ? "Chưa đủ căn cứ để chấp nhận kết quả ở bước này."
              : !verdict
                ? "Kiểm tra kết luận và nguồn dẫn."
                : null}
          </p>
        )}
        {node.key === "recovery" && (
          <p>
            Đã ghi nhận {rounds} vòng bổ sung.{" "}
            {stream.map((e, i) =>
              e.stage === "recovery" && e.phase === "start" ? (
                <button key={i} disabled={!seek} onClick={() => seek?.(i)}>
                  Bước {i + 1}
                </button>
              ) : null,
            )}
          </p>
        )}
        {node.key === "final" && !done && <p>Chờ kết quả được phép công bố.</p>}
        {node.key === "final" && done && run.reading?.limitation && (
          <p>{run.reading.limitation}</p>
        )}
        {node.key !== "question" &&
          node.key !== "final" &&
          scoped.map((o) => {
            const index = obligations.indexOf(o) + 1;
            return (
              <div key={o.id}>
                <b>Yêu cầu {index}</b> ·{" "}
                {publicText(
                  o.goal || o.needs?.join(", ") || "Đối chiếu báo cáo",
                  "Đối chiếu báo cáo",
                )}
                {node.eo && (
                  <p>
                    {o.retrieved?.length ?? 0} mục truy xuất ·{" "}
                    {o.delivered?.length ?? 0} mục đã chuyển ·{" "}
                    {o.status === "verified"
                      ? "Đã xác minh"
                      : "Chưa xác minh đủ"}
                  </p>
                )}
                {outputs.map((out, j) =>
                  out.eo === o.id ? (
                    <p
                      key={j}
                      className="output-leaf"
                      data-focused={last?.active_outputs?.includes(out.id)}
                    >
                      Đầu ra {j + 1} ·{" "}
                      {out.status === "verified"
                        ? "Đã xác minh"
                        : out.status === "blocked"
                          ? "Đã chặn"
                          : "Chưa xác minh"}
                      {out.depends_on
                        ?.map((id) => outputs.findIndex((v) => v.id === id))
                        .filter((k) => k >= 0)
                        .map((k) => (
                          <span key={k}> · Cần đầu ra {k + 1}</span>
                        ))}
                    </p>
                  ) : null,
                )}
              </div>
            );
          })}
        {(data || node.key === "reasoning") &&
          sourceIds.map((n) => (
            <CitationLink key={n} run={run} number={n} onOpen={onOpen} chip />
          ))}
        {(node.eo || ["final", "verifier", "calculator"].includes(node.key)) &&
          sections.map((s, i) => (
            <div key={i}>
              {node.key !== "calculator" &&
                s.claims.map((c, j) => (
                  <p key={j}>
                    <b>{s.title}</b> · {c.answer}{" "}
                    {c.citations.map((n) => (
                      <CitationLink
                        key={n}
                        run={run}
                        number={n}
                        onOpen={onOpen}
                      />
                    ))}
                  </p>
                ))}
              {node.key !== "final" &&
                s.proofs.map((p, k) => (
                  <Equation key={k} run={run} onOpen={onOpen} proof={p} />
                ))}
            </div>
          ))}
        {!hit &&
          !node.eo &&
          !data &&
          node.key !== "branches" &&
          !done &&
          last?.phase === "error" && <p>Luồng đã báo lỗi.</p>}
      </div>
    </div>
  );
}
type Camera = { x: number; y: number; z: number };

const limit = (n: number) => Math.min(3, Math.max(0.35, n));
export default function Flow({
  run,
  events,
  initial,
  hidden,
  onOpen,
  close,
}: {
  run: Run;
  events: FlowEvent[];
  initial: Explore;
  hidden: boolean;
  onOpen: (number: number) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [box, size] = useState({ width: 1200, height: 540 });
  const [cam, move] = useState<Camera | null>(null);
  const [fold, toggle] = useState(false);
  const [pin, select] = useState<string>();
  const [fullscreen, expand] = useState(false);
  const [detail, show] = useState(false);
  const [cursor, set] = useState<number | null>(initial.replay ? 0 : null);
  const [play, playing] = useState(!!initial.replay);
  const [speed, rate] = useState(1);
  const [initialEO, focus] = useState(initial.eo);
  const live = ["running", "waiting_document", "queued"].includes(run.state);
  const max = events.length - 1;
  const index = cursor === null ? max : Math.min(cursor, max);
  const replay = cursor !== null;
  const done = !live && index === max;
  const stream = events.slice(0, index + 1);
  const trace = snapshot(stream);
  const outcome = done ? run.result?.status || run.state : undefined;
  const states = Object.fromEntries(
    agents.map(([id]) => {
      const s = agentState(id, stream, outcome);
      return [
        id,
        (s === "active" || s === "recovery") && trace.last?.stage !== id
          ? "review"
          : s,
      ];
    }),
  ) as Record<Agent, Phase>;
  const vertical = box.width < 820;
  const { nodes, edges, width, height, active } = diagram(
    trace,
    stream,
    outcome,
    states,
    fold,
    vertical,
  );
  const current = nodes.find((n) => n.key === active) ?? nodes[0];
  const chosen =
    nodes.find(
      (n) =>
        n.key === pin || (initialEO !== undefined && n.eo?.id === initialEO),
    ) ?? current;
  const center = (z: number, node = { x: width / 2, y: height / 2 }) => ({
    x: box.width / 2 - node.x * z,
    y: box.height / 2 - node.y * z,
    z,
  });
  const camera =
    cam ?? center(Math.min(1.35, box.width / width, box.height / height));
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  function zoom(z: number, x = box.width / 2, y = box.height / 2) {
    const next = limit(z);
    move({
      x: x - ((x - camera.x) * next) / camera.z,
      y: y - ((y - camera.y) * next) / camera.z,
      z: next,
    });
  }
  function follow() {
    focus(undefined);
    select(undefined);
  }
  function seek(i: number) {
    playing(false);
    set(Math.max(0, Math.min(max, i)));
    follow();
  }
  useLayoutEffect(() => {
    const d = dialog.current!;
    if (hidden) return;
    d.showModal();
    const el = area.current!;
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      size({ width, height });
    });
    watcher.observe(el);
    const onFull = () =>
      expand(document.fullscreenElement === document.documentElement);
    document.addEventListener("fullscreenchange", onFull);
    onFull();
    return () => {
      watcher.disconnect();
      document.removeEventListener("fullscreenchange", onFull);
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
      d.close();
    };
  }, [hidden]);
  useEffect(() => {
    if (!play || hidden || max < 1) return;
    const timer = setTimeout(() => {
      if (index >= max) {
        playing(false);
        return;
      }
      set(index + 1);
      if (index + 1 >= max) playing(false);
    }, 1000 / speed);
    return () => clearTimeout(timer);
  }, [play, hidden, index, max, speed]);
  function restart() {
    seek(0);
    playing(true);
  }
  function inspect(node: Station) {
    select(node.key);
    focus(undefined);
    playing(false);
    show(true);
  }
  const replaying = play && max > 0 && index < max;
  const busy = !hidden && (live || replaying);
  const title = live
    ? run.result?.replay_of
      ? "Dữ liệu lưu"
      : stateLabel(run.state)
    : replay && max > 0
      ? replaying
        ? "Phát lại · thời gian minh họa"
        : done
          ? "Đã phát xong"
          : "Phát lại · tạm dừng"
      : "Lịch sử xử lý";
  return (
    <dialog
      className="flow"
      data-running={busy}
      ref={dialog}
      aria-label="Sơ đồ tác nhân"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <Mark size={26} />
        <h2>Sơ đồ tác nhân</h2>
        <span className="flow-mode">{title}</span>
        <ThemeButton />
        <button
          className="icon-button"
          aria-label={fullscreen ? "Thoát toàn màn hình" : "Xem toàn màn hình"}
          onClick={() => {
            if (fullscreen) void document.exitFullscreen();
            else
              void document.documentElement
                .requestFullscreen?.()
                .catch(() => {});
          }}
        >
          {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <button className="icon-button" aria-label="Đóng sơ đồ" onClick={close}>
          <X size={22} />
        </button>
      </header>
      <div className="flow-sub">
        <p>{publicText(run.question, "Câu hỏi về báo cáo")}</p>
        <div className="camera">
          <button
            disabled={trace.obligations.length < 2}
            title={fold ? "Mở các nhánh" : "Gộp các nhánh"}
            onClick={() => {
              toggle(!fold);
              move(null);
              follow();
            }}
          >
            <GitFork size={17} />
            <span>{fold ? "Mở nhánh" : "Gộp nhánh"}</span>
          </button>
          <button title="Thu nhỏ" onClick={() => zoom(camera.z / 1.2)}>
            <Minus size={18} />
          </button>
          <button title="Vừa khung" onClick={() => move(null)}>
            <Scan size={18} />
          </button>
          <button title="Phóng to" onClick={() => zoom(camera.z * 1.2)}>
            <Plus size={18} />
          </button>
          <button title="Đặt lại góc nhìn" onClick={() => move(center(1))}>
            <RotateCcw size={17} />
          </button>
          <button
            title="Đến bước hiện tại"
            onClick={() => {
              follow();
              move(center(Math.max(1.3, camera.z), current));
            }}
          >
            <LocateFixed size={19} />
          </button>
        </div>
      </div>
      <div className="map-wrap">
        <div
          ref={area}
          className="map"
          aria-label="Bản đồ tác nhân"
          tabIndex={0}
          onKeyDown={(e) => {
            const d = (
              {
                ArrowUp: [0, 40],
                ArrowDown: [0, -40],
                ArrowLeft: [40, 0],
                ArrowRight: [-40, 0],
              } as Record<string, number[]>
            )[e.key];
            if (d) {
              e.preventDefault();
              move({ ...camera, x: camera.x + d[0], y: camera.y + d[1] });
            }
          }}
          onWheel={(e) =>
            zoom(
              camera.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1),
              e.clientX - e.currentTarget.getBoundingClientRect().left,
              e.clientY - e.currentTarget.getBoundingClientRect().top,
            )
          }
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
          onPointerMove={(e) => {
            const old = pointers.current.get(e.pointerId);
            if (!old) return;
            const x = e.clientX,
              y = e.clientY;
            pointers.current.set(e.pointerId, { x, y });
            const other = [...pointers.current].find(
              ([id]) => id !== e.pointerId,
            )?.[1];
            if (other)
              zoom(
                (camera.z * Math.hypot(other.x - x, other.y - y)) /
                  Math.max(1, Math.hypot(other.x - old.x, other.y - old.y)),
              );
            else
              move((c) => {
                const p = c ?? camera;
                return { ...p, x: p.x + x - old.x, y: p.y + y - old.y };
              });
          }}
        >
          <div
            className="plane"
            style={{
              width,
              height,
              transform:
                "translate(" +
                camera.x +
                "px," +
                camera.y +
                "px) scale(" +
                camera.z +
                ")",
            }}
          >
            <svg className="paths" width={width} height={height} aria-hidden>
              <defs>
                {["observed", "planned", "moving", "return", "dependency"].map(
                  (k) => (
                    <marker
                      key={k}
                      id={"arrow-" + k}
                      className={k}
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M0 0 L10 5 L0 10 L3 5Z" fill="currentColor" />
                    </marker>
                  ),
                )}
              </defs>
              {edges.map(({ kind, path }, i) => (
                <g className={kind} key={i}>
                  <path d={path} markerEnd={"url(#arrow-" + kind + ")"} />
                  {kind === "moving" && busy && (
                    <circle
                      key={trace.last?.seq}
                      r="6"
                      style={{
                        offsetPath: 'path("' + path + '")',
                        animationDuration: 650 / speed + "ms",
                      }}
                    />
                  )}
                </g>
              ))}
            </svg>
            {nodes.map((n) => (
              <button
                key={n.key}
                data-node={n.key}
                data-phase={n.phase}
                data-current={current === n}
                aria-current={current === n ? "step" : undefined}
                aria-pressed={chosen === n}
                aria-label={n.label + " · " + phaseLabel(n.phase, replay)}
                className="station"
                style={{ left: n.x, top: n.y }}
                onClick={() => inspect(n)}
              >
                <Emblem node={n} />
                <strong>{n.label}</strong>
                {n.note && <small>{n.note}</small>}
              </button>
            ))}
          </div>
        </div>
        <div className="legend">
          <strong>Chọn một bước để xem chi tiết</strong>
          <span>Dự kiến</span>
          <span>Đã ghi nhận</span>
          <span>Bước hiện tại</span>
          {edges.some((e) => e.kind === "dependency") && <span>Phụ thuộc</span>}
          {trace.rounds > 0 && <span className="back">Bổ sung</span>}
        </div>
      </div>
      <div className="info-strip" data-expanded={detail}>
        <Inspection
          node={chosen}
          trace={trace}
          run={run}
          done={done}
          replay={replay}
          onOpen={(n) => {
            playing(false);
            onOpen(n);
          }}
          stream={stream}
          seek={!live ? seek : undefined}
        />
        <button
          className="icon-button"
          aria-expanded={detail}
          title={detail ? "Thu gọn chi tiết" : "Mở chi tiết"}
          onClick={() => show(!detail)}
        >
          <ChevronDown size={18} />
        </button>
      </div>
      <footer>
        {!live && max >= 0 ? (
          <>
            <div className="transport">
              <button title="Phát lại từ đầu" disabled={!max} onClick={restart}>
                <RotateCcw size={17} />
              </button>
              <button
                title="Bước trước"
                disabled={index === 0}
                onClick={() => seek(index - 1)}
              >
                <StepBack size={18} />
              </button>
              <button
                className="play"
                disabled={!max}
                title={replaying ? "Tạm dừng" : "Phát"}
                onClick={() => {
                  if (play) playing(false);
                  else if (index === max) restart();
                  else {
                    follow();
                    playing(true);
                  }
                }}
              >
                {replaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <button
                title="Bước sau"
                disabled={index === max}
                onClick={() => seek(index + 1)}
              >
                <StepForward size={18} />
              </button>
            </div>
            <span>
              {index + 1} / {max + 1}
            </span>
            <input
              type="range"
              min={0}
              max={max}
              value={index}
              onChange={(e) => seek(+e.target.value)}
              aria-label="Dòng thời gian"
            />
            <select
              aria-label="Tốc độ"
              value={speed}
              onChange={(e) => rate(+e.target.value)}
            >
              {[0.5, 1, 1.5, 2].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
            <select
              className="events"
              aria-label="Chọn sự kiện"
              value={index}
              onChange={(e) => seek(+e.target.value)}
            >
              {events.map((ev, i) => (
                <option key={ev.seq} value={i}>
                  {i + 1}. {eventLabel(ev)}
                </option>
              ))}
            </select>
          </>
        ) : (
          <p role="status">
            {trace.last
              ? "Bước " + (index + 1) + " · " + eventLabel(trace.last)
              : live
                ? "Chờ sự kiện đầu tiên…"
                : "Chưa có lịch sử sự kiện để phát lại."}
          </p>
        )}
      </footer>
    </dialog>
  );
}
