import type { FlowEvent, Obligation } from "./api";
import type { Agent, Phase, snapshot } from "./agent-state";

type Trace = ReturnType<typeof snapshot>;
type Point = { x: number; y: number };
export type Station = Point & {
  key: string;
  label: string;
  agent?: Agent;
  eo?: Obligation;
  phase: Phase;
  note?: string;
};
type Edge = {
  path: string;
  kind: "observed" | "planned" | "dependency" | "return" | "moving";
};
export function diagram(
  trace: Trace,
  events: FlowEvent[],
  status: string | undefined,
  phases: Record<Agent, Phase>,
  fold: boolean,
  vertical: boolean,
) {
  const { last, obligations: all, scope, rounds, outputs, retrieved } = trace;
  const active =
    last?.stage === "conversation" ? "question" : last?.stage || "question";
  const used = (key: string) => events.some((e) => e.stage === key);
  const adjacent = (a: string, b: string) =>
    events.some(
      (e, i) =>
        e.stage === b &&
        events[i - 1]?.stage === a &&
        events[i - 1].phase !== "error",
    );
  const previous = events.at(-2)?.stage;
  const resumed = previous === "recovery";
  const grouped = fold && all.length > 1;
  const count = grouped ? 1 : Math.max(1, all.length);
  const height = vertical ? 620 : Math.max(460, count * 128 + 60);
  const width = vertical ? Math.max(396, count * 122) : 1370;
  const mid = height / 2 - 10;
  const cx = width / 2;
  const nodes: Station[] = [];
  const edges: Edge[] = [];
  const point = (
    key: string,
    label: string,
    x: number,
    y: number,
    mx: number,
    my: number,
    phase: Phase,
    note?: string,
    eo?: Obligation,
  ) => {
    const node = {
      key,
      label,
      x: vertical ? cx + mx : x,
      y: vertical ? my : mid + y,
      agent: Object.hasOwn(phases, key) ? (key as Agent) : undefined,
      phase,
      note,
      eo,
    };
    nodes.push(node);
    return node;
  };
  const link = (
    a: Station,
    b: Station,
    observed: boolean,
    moving = false,
    bend = 0,
    kind?: Edge["kind"],
  ) => {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const stacked = Math.abs(dx) < 3 || (vertical && Math.abs(dy) >= 105);
    const ax = stacked ? 0 : Math.sign(dx) * 39,
      ay = stacked ? Math.sign(dy) * 39 : 0;
    const x1 = a.x + ax,
      y1 = a.y + ay,
      x2 = b.x - ax * 1.12,
      y2 = b.y - ay * 1.12;
    const mx = (x1 + x2) / 2,
      my = (y1 + y2) / 2;
    const path =
      bend && stacked && a.x === b.x && !vertical
        ? "M" +
          (a.x + Math.sign(bend) * 33) +
          "," +
          (a.y + Math.sign(dy) * 15) +
          " C" +
          (a.x + bend) +
          "," +
          a.y +
          " " +
          (b.x + bend) +
          "," +
          b.y +
          " " +
          (b.x + Math.sign(bend) * 39) +
          "," +
          (b.y - Math.sign(dy) * 15)
        : stacked
          ? "M" +
            x1 +
            "," +
            y1 +
            " C" +
            (x1 + bend) +
            "," +
            my +
            " " +
            (x2 + bend) +
            "," +
            my +
            " " +
            x2 +
            "," +
            y2
          : "M" +
            x1 +
            "," +
            y1 +
            " C" +
            mx +
            "," +
            (y1 + bend) +
            " " +
            mx +
            "," +
            (y2 + bend) +
            " " +
            x2 +
            "," +
            y2;
    edges.push({
      path,
      kind:
        moving && observed && last?.phase !== "error"
          ? "moving"
          : kind === "return" && !observed
            ? "planned"
            : kind || (observed ? "observed" : "planned"),
    });
  };
  const live = (s: string) => active === s && (!status || s === "final");
  const q = point(
    "question",
    "Câu hỏi",
    70,
    0,
    -130,
    48,
    last?.stage === "conversation" && last.phase === "start"
      ? "active"
      : events.some((e) => e.stage === "conversation" && e.phase === "end")
        ? "success"
        : "idle",
  );
  const co = point(
    "coordinator",
    "Điều phối",
    240,
    0,
    0,
    48,
    phases.coordinator,
  );
  const ev = point("evidence", "Tìm nguồn", 595, 0, 0, 292, phases.evidence);
  const data = point(
    "data",
    "Kho EF-EG",
    775,
    0,
    130,
    292,
    retrieved ? "success" : "idle",
    retrieved ? retrieved + " mục" : undefined,
  );
  const reason = point(
    "reasoning",
    "Suy luận",
    955,
    0,
    -130,
    292,
    phases.reasoning,
  );
  const verify = point(
    "verifier",
    "Xác minh",
    1130,
    0,
    -130,
    420,
    phases.verifier,
  );
  const end = point("final", "Trả lời", 1300, 0, -130, 545, phases.final);
  link(q, co, adjacent("conversation", "coordinator"), live("coordinator"));
  const eonodes: Station[] = [];
  for (let i = 0; i < count; i++) {
    const eo = grouped ? undefined : all[i];
    const focus = !!eo && scope.includes(eo.id);
    const size = eo
      ? outputs.filter((o) => o.eo === eo.id).length
      : outputs.length;
    const node = point(
      eo ? "eo" + i : "branches",
      eo ? "Yêu cầu " + (i + 1) : grouped ? all.length + " yêu cầu" : "Yêu cầu",
      415,
      (i - (count - 1) / 2) * 128,
      (i - (count - 1) / 2) * 122,
      169,
      eo?.status === "verified"
        ? "success"
        : eo && ["blocked", "failed"].includes(eo.status)
          ? "error"
          : focus && !status
            ? "transfer"
            : grouped && all.every((o) => o.status === "verified")
              ? "success"
              : "idle",
      size ? size + " đầu ra" : undefined,
      eo,
    );
    eonodes.push(node);
    link(
      co,
      node,
      !!all.length && used("coordinator"),
      live("coordinator") && last?.phase === "end" && count === 1,
    );
    const visited = events.some(
      (e) =>
        e.stage === "evidence" &&
        (grouped ||
          (!!eo &&
            (e.active_obligations?.includes(eo.id) ||
              (e.obligations?.length === 1 && e.obligations[0].id === eo.id) ||
              e.active_outputs?.some((k) =>
                outputs.some((o) => o.id === k && o.eo === eo.id),
              )))),
    );
    link(
      node,
      ev,
      visited,
      live("evidence") &&
        !resumed &&
        last?.phase === "start" &&
        (grouped || (focus && scope.length === 1)),
    );
  }
  if (!grouped)
    all.forEach((eo, i) => {
      const parents = new Set(eo.depends_on ?? []);
      for (const o of outputs.filter((o) => o.eo === eo.id)) {
        for (const key of o.depends_on ?? []) {
          const parent = outputs.find((v) => v.id === key);
          if (parent) parents.add(parent.eo);
        }
      }
      for (const p of parents) {
        const j = all.findIndex((o) => o.id === p);
        if (j !== -1 && j !== i)
          link(
            eonodes[j],
            eonodes[i],
            false,
            false,
            vertical ? 50 : 75,
            "dependency",
          );
      }
    });
  link(ev, data, !!retrieved, live("evidence") && last?.phase === "end");
  if (vertical)
    link(
      ev,
      reason,
      adjacent("evidence", "reasoning"),
      live("reasoning") && !resumed,
    );
  else
    link(
      data,
      reason,
      !!retrieved && adjacent("evidence", "reasoning"),
      live("reasoning") && !resumed,
    );
  const calc = used("calculator");
  link(
    reason,
    verify,
    adjacent("reasoning", "verifier"),
    live("verifier") && !resumed && last?.phase === "start",
  );
  if (calc) {
    const tool = point(
      "calculator",
      "Tính toán",
      1130,
      144,
      0,
      420,
      phases.calculator,
    );
    const nested = adjacent("verifier", "calculator");
    link(
      nested ? verify : reason,
      tool,
      nested || adjacent("reasoning", "calculator"),
      live("calculator") && last?.phase === "start",
      nested ? (vertical ? -46 : -102) : 0,
    );
    link(
      tool,
      verify,
      adjacent("calculator", "verifier"),
      live("verifier") && !resumed && last?.phase === "end",
      vertical ? 46 : 102,
    );
  }
  if (rounds || used("recovery")) {
    const recovery = point(
      "recovery",
      "Bổ sung",
      854,
      -149,
      128,
      486,
      last?.stage === "recovery" ? "recovery" : "review",
      "Vòng " + Math.max(rounds, 1),
    );
    for (const src of [verify, reason, ev]) {
      if (adjacent(src.key, "recovery"))
        link(
          src,
          recovery,
          true,
          live("recovery") && previous === src.key,
          vertical ? -58 : 0,
          "return",
        );
    }
    for (const next of [ev, reason, verify]) {
      if (adjacent("recovery", next.key))
        link(
          recovery,
          next,
          true,
          live(next.key) && resumed,
          vertical ? 40 : 0,
          "return",
        );
    }
  }
  link(
    verify,
    end,
    adjacent("verifier", "final"),
    live("final") && last?.phase === "start",
  );
  return { width, height, nodes, edges, active };
}
