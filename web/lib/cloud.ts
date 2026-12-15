import type { ReadingProof, ReadingSection, GraphRun } from "./api";

export type Pin = {
  filing: string;
  document?: string;
  attempt?: string;
  snapshot_id: string;
  document_id: string;
};
export const kinds = {
  company: "Doanh nghiệp",
  report: "Báo cáo",
  section: "Phần",
  table: "Bảng",
  text: "Văn bản",
  anchor: "Vị trí nguồn",
  source_fact: "Dữ kiện",
  derived_metric: "Chỉ tiêu dẫn xuất",
  group: "Nhóm",
  proof: "Phép tính",
  claim: "Kết luận đã xác minh",
};
export type Kind = keyof typeof kinds;
export type CloudNode = {
  id: string;
  kind: Kind;
  label: string;
  company?: string;
  name?: string;
  ticker?: string;
  year?: string | number;
  scope?: string;
  pin?: Pin;
  origin?: string;
  status?: string;
  pdf?: boolean;
  filename?: string;
  revision?: string;
  reports?: number;
  pages?: number;
  tables?: number;
  texts?: number;
  facts?: number;
  nodes?: number;
  edges?: number;
  section?: string;
  page?: number;
  group?: Kind;
  parent?: string;
  proof?: ReadingProof;
  refs?: number[];
  detail?: {
    location?: import("@/lib/evidence").PdfLocation | null;
    page?: number;
    pointer?: string;
    value?: string;
    row?: string[];
    columns?: string[];
    cell_nodes?: (string | null)[];
    table_rows?: { node: string | null; label: string }[];
    title?: string;
    label?: string;
    unit?: string;
    period?: string;
    column?: string;
  };
};
export type Edge = { source: string; target: string; relation: string };
export type Model = { nodes: CloudNode[]; edges: Edge[] };
export type Cloud = Model & {
  run?: GraphRun | null;
  scope: "universe" | "company" | "report" | "evidence" | "search";
  version: string;
  total_nodes: number;
  total_edges: number;
  total: number;
  next: number | null;
  truncated: boolean;
  selected?: string;
  citation_map?: Record<string, string>;
  report?: CloudNode;
  pages?: number[];
  sections?: string[];
  indexing?: number;
  reports?: number;
  snapshots?: number;
  pending_count?: number;
  pending?: {
    scope?: "personal" | "public";
    label: string;
    status: string;
    document: string;
    attempt?: string;
  }[];
};

export const count = (n?: number) =>
  n == null ? "…" : n.toLocaleString("vi-VN");
export const sectionName = (s: string) =>
  (
    ({
      B01: "Bảng cân đối kế toán",
      B02: "Kết quả hoạt động kinh doanh",
      B03: "Lưu chuyển tiền tệ",
      B09: "Thuyết minh",
    }) as Record<string, string>
  )[s] || s;
export function summarize(data: Cloud): Cloud {
  if (data.scope !== "universe" && data.scope !== "company") return data;
  const nodes = data.nodes.slice(),
    edges = data.edges.slice();
  for (const n of data.nodes) {
    if (n.kind !== "report") continue;
    for (const [key, group] of [
      ["tables", "table"],
      ["texts", "text"],
      ["facts", "source_fact"],
    ] as const) {
      if (!n[key]) continue;
      const id = "group:" + key + ":" + n.id;
      nodes.push({
        id,
        label: count(n[key]) + " " + kinds[group].toLowerCase(),
        kind: "group",
        group,
        pin: n.pin,
        company: n.company,
        parent: n.id,
      });
      edges.push({ source: n.id, target: id, relation: "contains" });
    }
  }
  return { ...data, nodes, edges };
}

// Proofs and verified claims are siblings. The reading contract does not certify
// a one-to-one link between them, even when their formatted amounts match.
export function lineage(
  map: Record<string, string>,
  sections: ReadingSection[],
): Model {
  const nodes: CloudNode[] = [],
    edges: Edge[] = [];
  function add(label: string, refs: number[], proof?: ReadingProof) {
    const sources = [...new Set(refs.map((n) => map[n - 1]).filter(Boolean))];
    if (!sources.length) return;
    const id = "runtime:" + nodes.length;
    nodes.push({ id, label, kind: proof ? "proof" : "claim", proof, refs });
    for (const source of sources)
      edges.push({
        source,
        target: id,
        relation: proof ? "operand" : "citation",
      });
  }
  for (const s of sections) {
    for (const p of s.proofs)
      add(
        "Tính · " + s.title,
        Object.values(p.operands).flatMap((o) => o.citations ?? [o.citation]),
        p,
      );
    for (const c of s.claims) add("✓ " + c.answer, c.citations);
  }
  return { nodes, edges };
}

export function seed(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}
const turn = 2.39996323;
// Position membership levels independently. The local coordinate system is
// independent of viewport, selection, focus and animation timing.
export function arrange(data: Cloud) {
  const { nodes, edges } = data;
  const ids = new Map(nodes.map((n, i) => [n.id, i]));
  const links: number[][] = nodes.map(() => []);
  const parents = new Map<string, string>();
  for (const e of edges) {
    const a = ids.get(e.source),
      b = ids.get(e.target);
    if (a == null || b == null) continue;
    links[a].push(b);
    links[b].push(a);
    parents.set(e.target, e.source);
  }
  const semantic = data.scope === "evidence";
  const roots = nodes.filter((n) => !parents.has(n.id) && !n.parent);
  const centers = new Map<string, { x: number; y: number; z: number }>();
  function scatter(i: number, total: number, angle: number, radius: number) {
    const a = i * turn + angle,
      r = radius * Math.sqrt((i + 0.15) / Math.max(total, 1));
    return {
      x: 1.65 * r * Math.cos(a),
      y: r * Math.sin(a),
      z: radius * (seed("depth" + i + angle) - 0.5) * 1.24,
    };
  }
  roots.forEach((n, i) =>
    centers.set(
      n.id,
      roots.length === 1
        ? { x: 0, y: 0, z: 0 }
        : scatter(i, roots.length, 0.49, 100),
    ),
  );
  const siblings = new Map<string, number>();
  function position(n: CloudNode) {
    const p = n.parent || parents.get(n.id),
      base = p ? centers.get(p) : null;
    if (!base || !p)
      return centers.get(n.id) ?? scatter(ids.get(n.id)!, nodes.length, 0, 100);
    const i = siblings.get(p) || 0;
    siblings.set(p, i + 1);
    const size = links[ids.get(p)!].length;
    const r = Math.min(1.9, Math.sqrt(15 / Math.max(2, roots.length)));
    const a = i * turn + seed(p + "#") * 6.28,
      length =
        r *
        (n.parent
          ? 6 + seed(n.id) * 5
          : Math.min(36, 12 + Math.sqrt(i + 1) * 5 + seed(n.id) * 5));
    const pt = {
      x: base.x + Math.cos(a) * length * 1.24,
      y: base.y + Math.sin(a) * length,
      z: base.z + (seed("z" + n.id) - 0.5) * length * 1.8,
    };
    if (size > 25 && !n.parent) {
      const offset = scatter(
        i,
        size,
        a * 0.17,
        Math.min(95, 14 * Math.sqrt(size)) * r * 0.63,
      );
      pt.x = base.x + offset.x;
      pt.y = base.y + offset.y;
      pt.z = base.z + offset.z;
    }
    centers.set(n.id, pt);
    return pt;
  }
  if (!semantic)
    nodes
      .filter((n) => n.kind !== "group" && !centers.has(n.id))
      .forEach(position);
  const ps = nodes.map((n, i) =>
    semantic
      ? scatter(i, nodes.length, seed(n.id) * 0.9, 100)
      : (centers.get(n.id) ?? position(n)),
  );
  // Bounded relaxation. Hubs attract softly to avoid collapsing dense tables.
  if (semantic) {
    for (let step = 0; step < 14; step++) {
      const next = ps.map((p, i) => {
        const v = { ...p },
          neighbors = links[i];
        for (const j of neighbors) {
          const q = ps[j],
            k =
              (0.14 / Math.max(1, neighbors.length)) *
              Math.min(1, 4 / Math.sqrt(links[j].length));
          v.x += (q.x - p.x) * k;
          v.y += (q.y - p.y) * k;
          v.z += (q.z - p.z) * k;
        }
        return v;
      });
      ps.splice(0, ps.length, ...next);
    }
  }
  // Resolve close initial projections locally. Never modify graph connectivity.
  const gap = Math.min(19, 158 / Math.sqrt(nodes.length));
  for (let step = 0; step < 6; step++) {
    const grid = new Map<number, typeof ps>();
    for (const p of ps) {
      const cell = Math.floor(p.x / gap) + 10000 * Math.floor(p.y / gap);
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++) {
          for (const q of grid.get(cell + x + y * 10000) ?? []) {
            const dx = p.x - q.x,
              dy = p.y - q.y,
              d2 = dx * dx + dy * dy;
            if (d2 >= gap * gap) continue;
            const k = 0.45 * (gap / Math.sqrt(0.00001 + d2) - 1);
            p.x += dx * k;
            p.y += dy * k;
            q.x -= dx * k;
            q.y -= dy * k;
          }
        }
      if (!grid.has(cell)) grid.set(cell, []);
      grid.get(cell)!.push(p);
    }
  }
  return ps;
}
