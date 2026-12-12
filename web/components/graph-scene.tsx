"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Focus, Minus, Plus, Rotate3D } from "lucide-react";

export const styles = {
  source_fact: { name: "Dữ kiện", symbol: "●", color: "#64deff" },
  table: { name: "Bảng", symbol: "■", color: "#8ba9ff" },
  text: { name: "Văn bản", symbol: "▲", color: "#ffbf85" },
  anchor: { name: "Vị trí nguồn", symbol: "◆", color: "#b9c9ec" },
  derived_metric: { name: "Chỉ tiêu dẫn xuất", symbol: "⬢", color: "#d7a7ef" },
};
export type GraphNode = {
  node_id: string;
  kind: keyof typeof styles;
  citation_match: boolean;
  detail: {
    page?: number;
    pointer?: string;
    value?: unknown;
    row?: string[];
    columns?: string[];
    table_rows?: { label: string; node: string | null }[];
    title?: string;
    label?: string;
    period?: string;
    unit?: string;
    cell_nodes?: (string | null)[];
  };
};
export type GraphData = {
  nodes: GraphNode[];
  edges: { source: string; target: string; relation: string }[];
  selected: string;
  filing: string;
  link_level: string;
  total_nodes: number;
};
export function cellColumn(n: GraphNode) {
  const col = n.detail.pointer?.match(/\/rows\/\d+\/(\d+)$/);
  return col ? Number(col[1]) : undefined;
}
export function tableName(title?: string) {
  const forms: Record<string, string> = {
    B01: "Bảng cân đối kế toán",
    B02: "Báo cáo kết quả hoạt động kinh doanh",
    B03: "Báo cáo lưu chuyển tiền tệ",
    B09: "Thuyết minh báo cáo tài chính",
  };
  return title && forms[title] ? title + " · " + forms[title] : title;
}
export function titleOf(n: GraphNode) {
  const d = n.detail,
    col = cellColumn(n);
  if (n.kind === "table") return tableName(d.title) || "Bảng nguồn";
  if (d.label || d.row?.[0])
    return String(d.label || d.row?.[0]).replace(/^\s*\d+[.)]\s+/, "");
  if (typeof d.value === "string")
    return d.value.length > 90 ? d.value.slice(0, 87) + "…" : d.value;
  return (
    (col !== undefined && d.columns?.[col]) ||
    tableName(d.title) ||
    styles[n.kind].name
  );
}
function nodeLabel(n: GraphNode, compact = false) {
  const d = n.detail,
    col = cellColumn(n);
  if (col !== undefined && col > 0 && d.row) {
    const field = d.columns?.[col] || d.period;
    return compact
      ? titleOf(n)
      : [field, d.row[col]].filter(Boolean).join(" · ");
  }
  return titleOf(n);
}
type Vec = THREE.Vector3;
function layout(graph: GraphData, positions: Map<string, Vec>) {
  const neighbors = new Map(
    graph.nodes.map((n) => [n.node_id, [] as GraphNode[]]),
  );
  const byId = new Map(graph.nodes.map((n) => [n.node_id, n]));
  graph.edges.forEach((e) => {
    neighbors.get(e.source)?.push(byId.get(e.target)!);
    neighbors.get(e.target)?.push(byId.get(e.source)!);
  });
  // Lay out the real fan-out of each hub. Source cells from a row occupy the same branch.
  const hubs = [...graph.nodes].sort(
    (a, b) =>
      neighbors.get(b.node_id)!.length - neighbors.get(a.node_id)!.length,
  );
  const processed = new Set<string>();
  for (const [index, hub] of hubs.entries()) {
    if (!positions.has(hub.node_id)) {
      const neighbour = neighbors
        .get(hub.node_id)!
        .find((n) => positions.has(n.node_id));
      const base = neighbour
        ? positions.get(neighbour.node_id)!
        : new THREE.Vector3();
      positions.set(
        hub.node_id,
        base
          .clone()
          .add(
            new THREE.Vector3(
              index ? 22 * Math.cos(index * 2.4) : 0,
              index ? 18 * Math.sin(index * 2.4) : 0,
              0,
            ),
          ),
      );
    }
    const groups = new Map<string, GraphNode[]>();
    for (const n of neighbors.get(hub.node_id)!) {
      if (processed.has(n.node_id)) continue;
      const row = n.detail.pointer?.match(/^(.*\/rows\/\d+)(?:\/\d+)?$/);
      const group = row ? n.detail.page + ":" + row[1] : n.node_id;
      if (!groups.has(group)) groups.set(group, []);
      if (!groups.get(group)!.includes(n)) groups.get(group)!.push(n);
    }
    let groupIndex = 0;
    for (const members of groups.values()) {
      const i = groupIndex++,
        count = groups.size;
      const angle = i * 2.399963 + 0.32;
      const radius =
        count > 3 ? 32 + 57 * Math.sqrt((i + 0.4) / count) : 21 + 4 * i;
      const center = positions
        .get(hub.node_id)!
        .clone()
        .add(
          new THREE.Vector3(
            1.45 * radius * Math.cos(angle),
            radius * 0.82 * Math.sin(angle),
            22 * Math.sin(angle * 1.65),
          ),
        );
      members.sort((a, b) => (cellColumn(a) ?? -1) - (cellColumn(b) ?? -1));
      members.forEach((n, j) => {
        if (positions.has(n.node_id)) return;
        const spread = j - (members.length - 1) / 2;
        const pos = center
          .clone()
          .add(
            new THREE.Vector3(
              -Math.sin(angle) * spread * 5.6,
              Math.cos(angle) * spread * 5.6,
              spread * 4.2,
            ),
          );
        // Keep new endpoints separated from the nodes already visible before expansion.
        for (
          let k = 0;
          k < 18 &&
          [...positions.values()].some(
            (v) => Math.hypot(v.x - pos.x, v.y - pos.y) < 5.8,
          );
          k++
        ) {
          pos.x += 3 * Math.cos(angle + k * 0.16);
          pos.y += 3 * Math.sin(angle + k * 0.16);
        }
        positions.set(n.node_id, pos);
      });
    }
    processed.add(hub.node_id);
  }
  return neighbors;
}
function glyph(kind: keyof typeof styles) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!,
    color = styles[kind].color;
  const glow = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  glow.addColorStop(0, color + "ae");
  glow.addColorStop(0.42, color + "36");
  glow.addColorStop(1, color + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.beginPath();
  if (kind === "source_fact") ctx.arc(64, 64, 20, 0, Math.PI * 2);
  else {
    const sides = kind === "text" ? 3 : kind === "derived_metric" ? 6 : 4;
    const start = kind === "table" ? Math.PI / 4 : -Math.PI / 2;
    for (let i = 0; i < sides; i++) {
      const t = start + (2 * Math.PI * i) / sides;
      const x = 64 + 23 * Math.cos(t),
        y = 64 + 23 * Math.sin(t);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#f7fbff";
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
export function GraphScene({
  graph,
  selected,
  onSelect,
  fromCitation,
}: {
  graph: GraphData;
  selected: string;
  onSelect: (n: GraphNode) => void;
  fromCitation: boolean;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const host = useRef<HTMLDivElement>(null),
    overlay = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, Vec>()),
    pose = useRef<{ camera: Vec; target: Vec } | null>(null);
  const commands = useRef<{
    select: (id: string) => void;
    zoom: (v: number) => void;
    fit: () => void;
  } | null>(null);
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    if (unavailable) return;
    const canvas = document.createElement("canvas");
    let renderer: THREE.WebGLRenderer;
    try {
      // Probe the same canvas to avoid a second context on limited GPUs.
      const context = canvas.getContext("webgl2", {
        antialias: true,
        alpha: true,
      });
      if (!context) throw new Error("WebGL 2 unavailable");
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: true,
      });
    } catch {
      const fallback = requestAnimationFrame(() => setUnavailable(true));
      return () => cancelAnimationFrame(fallback);
    }
    const el = host.current!,
      layer = overlay.current!;
    const neighbors = layout(graph, cache.current),
      coords = cache.current;
    const byId = new Map(graph.nodes.map((n) => [n.node_id, n]));
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(41, 1, 0.1, 2000);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.prepend(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.minDistance = 22;
    controls.maxDistance = 770;
    const textures = new Map(
      Object.keys(styles).map((k) => [k, glyph(k as keyof typeof styles)]),
    );
    const dots = new Map<string, THREE.Sprite>();
    for (const node of graph.nodes) {
      const dot = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.get(node.kind),
          transparent: true,
          depthWrite: false,
        }),
      );
      dot.position.copy(coords.get(node.node_id)!);
      dots.set(node.node_id, dot);
      scene.add(dot);
    }
    // Smooth each real table→cell edge toward the centroid of its source row.
    // The row centroid is a bend in the line, never a new node or connection.
    const bundleKey = (from: string, to: string) => {
      const target = byId.get(to)!;
      const prefix = target.detail.pointer?.match(
        /^(.*\/rows\/\d+)\/\d+$/,
      )?.[1];
      return byId.get(from)?.kind === "table" && prefix
        ? [from, target.detail.page, prefix].join("|")
        : "";
    };
    const bundles = new Map<string, Vec[]>();
    for (const edge of graph.edges) {
      const key = bundleKey(edge.source, edge.target);
      if (key) {
        if (!bundles.has(key)) bundles.set(key, []);
        bundles.get(key)!.push(coords.get(edge.target)!);
      }
    }
    const lines = graph.edges.map((e) => {
      const a = coords.get(e.source)!,
        b = coords.get(e.target)!;
      const material = new THREE.LineBasicMaterial({
        color: 0x608fd9,
        transparent: true,
        opacity: 0.56,
      });
      const bundle = bundles.get(bundleKey(e.source, e.target));
      const middle = bundle?.length
        ? bundle
            .reduce((v, p) => v.add(p), new THREE.Vector3())
            .divideScalar(bundle.length)
        : b;
      const direction = middle.clone().sub(a);
      const bend = new THREE.Vector3(
        -direction.y * 0.13,
        direction.x * 0.1,
        direction.length() * 0.18,
      );
      const curve = new THREE.CubicBezierCurve3(
        a,
        a.clone().lerp(middle, 0.3).add(bend),
        a.clone().lerp(middle, 0.83).addScaledVector(bend, 0.43),
        b,
      );
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)),
        material,
      );
      scene.add(line);
      // Arrowheads follow the persisted source → target, even for incoming edges.
      const dir = curve.getTangent(1).normalize();
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.65, 2, 5),
        new THREE.MeshBasicMaterial({ color: 0x7cd7ff }),
      );
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      tip.position.copy(b).addScaledVector(dir, -3.7);
      scene.add(tip);
      return { edge: e, line, tip, curve };
    });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.3, 3.65, 64),
      new THREE.MeshBasicMaterial({
        color: 0xb6f1ff,
        side: THREE.DoubleSide,
        depthTest: false,
      }),
    );
    scene.add(ring);
    ring.renderOrder = 3;
    const spark = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.get("source_fact"),
        depthTest: false,
      }),
    );
    spark.scale.setScalar(8);
    spark.visible = false;
    scene.add(spark);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let active = "",
      hover = "",
      frame = 0,
      baseDistance = 220;
    let pulse: {
      path: { curve: THREE.CubicBezierCurve3; reverse: boolean }[];
      start: number;
    } | null = null;
    let pan: { remaining: Vec; last: number } | null = null;
    const labels = new Map<string, HTMLButtonElement>();
    for (const node of graph.nodes) {
      const l = document.createElement("button");
      l.type = "button";
      l.dataset.nodeId = node.node_id;
      l.className = "net-label";
      l.hidden = true;
      l.onclick = () => selectRef.current(node);
      layer.appendChild(l);
      labels.set(node.node_id, l);
    }
    function request() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function draw(time: number) {
      frame = 0;
      if (pan) {
        const amount = pan.remaining
          .clone()
          .multiplyScalar(1 - Math.exp(-Math.max(1, time - pan.last) / 70));
        pan.last = time;
        camera.position.add(amount);
        controls.target.add(amount);
        pan.remaining.sub(amount);
        if (pan.remaining.length() < 0.12) pan = null;
        else request();
      }
      controls.update();
      camera.updateMatrixWorld();
      ring.quaternion.copy(camera.quaternion);
      if (pulse) {
        const t = Math.max(0, (time - pulse.start) / 680);
        spark.visible = t < 1;
        if (t < 1) {
          const progress = t * pulse.path.length,
            step = pulse.path[Math.floor(progress)],
            u = progress % 1;
          spark.position.copy(step.curve.getPoint(step.reverse ? 1 - u : u));
          request();
        } else pulse = null;
      }
      renderer.render(scene, camera);
      const w = el.clientWidth,
        h = el.clientHeight;
      const distance = camera.position.distanceTo(controls.target);
      const used: { x: number; y: number; w: number }[] = [],
        seen = new Set<string>();
      const priority = (n: GraphNode) =>
        n.node_id === active
          ? 1000
          : n.node_id === hover
            ? 900
            : n.kind === "table" || n.kind === "text"
              ? 85
              : n.kind === "source_fact"
                ? 65
                : 0;
      const sorted = [...graph.nodes].sort((a, b) => priority(b) - priority(a));
      for (const n of sorted) {
        const l = labels.get(n.node_id)!;
        l.hidden = true;
        const key = n.node_id,
          main = key === active,
          hot = key === hover;
        l.dataset.selected = String(main);
        if (
          !main &&
          !hot &&
          used.length >=
            (distance < baseDistance * 0.76
              ? w < 580
                ? 6
                : 12
              : w < 580
                ? 3
                : 5)
        )
          continue;
        const compact = !main && !hot;
        const caption = nodeLabel(n, compact);
        if (
          compact &&
          (seen.has(caption) || (n.kind === "anchor" && !n.detail.row))
        )
          continue;
        const pt = coords.get(key)!.clone().project(camera);
        if (pt.z < -1 || pt.z > 1 || Math.abs(pt.x) > 1 || Math.abs(pt.y) > 1)
          continue;
        l.textContent = caption;
        l.dataset.kind = n.kind;
        l.title = caption;
        l.hidden = false;
        const width = l.offsetWidth,
          px = ((pt.x + 1) * w) / 2,
          py = ((1 - pt.y) * h) / 2;
        const x = Math.max(6, Math.min(w - width - 6, px - width / 2));
        const above = py - ((main ? 16 : 10) + l.offsetHeight);
        const candidates = [above, py + 14];
        const y = candidates.find(
          (top) =>
            top >= 62 &&
            top + l.offsetHeight < h - 55 &&
            !used.some(
              (r) =>
                x < r.x + r.w + 8 &&
                x + width + 8 > r.x &&
                Math.abs(top - r.y) < 34,
            ),
        );
        if (y === undefined) {
          l.hidden = true;
          continue;
        }
        l.style.transform =
          "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
        used.push({ x, y, w: width });
        seen.add(caption);
      }
    }
    function overview() {
      const box = new THREE.Box3().setFromPoints(
        graph.nodes.map((n) => coords.get(n.node_id)!),
      );
      if (box.isEmpty()) return;
      const c = box.getCenter(new THREE.Vector3()),
        s = box.getSize(new THREE.Vector3());
      baseDistance = Math.max(
        75,
        (Math.max(s.y * 0.5, (s.x * 0.5) / camera.aspect) /
          Math.tan(THREE.MathUtils.degToRad(20.5))) *
          1.18 +
          s.z * 0.48,
      );
      controls.target.copy(c);
      camera.position.copy(c).add(new THREE.Vector3(0, 0, baseDistance));
      pan = null;
      request();
    }
    function resize() {
      if (!el.clientWidth || !el.clientHeight) return;
      const previous = camera.aspect;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      // Refit after rotating a device or moving between split and stacked panes.
      if (Math.abs(camera.aspect - previous) > 0.01) overview();
      request();
    }
    resize();
    overview();
    if (pose.current) {
      camera.position.copy(pose.current.camera);
      controls.target.copy(pose.current.target);
    }
    controls.update();
    camera.updateMatrixWorld();
    const highlight = (id: string) => {
      if (!dots.has(id) || active === id) return;
      const first = !active;
      active = id;
      pan = null;
      const direct = new Set(neighbors.get(id)!.map((n) => n.node_id));
      for (const n of graph.nodes) {
        const dot = dots.get(n.node_id)!,
          isActive = n.node_id === id;
        const size =
          n.kind === "anchor" ? 8 : n.kind === "source_fact" ? 13 : 17;
        dot.scale.setScalar(
          size * (isActive ? 1.35 : direct.has(n.node_id) ? 1.12 : 1),
        );
        dot.material.opacity = isActive || direct.has(n.node_id) ? 1 : 0.7;
      }
      ring.position.copy(coords.get(id)!);
      ring.scale.setScalar(byId.get(id)!.kind === "anchor" ? 1 : 1.35);
      const sourceLink = (key: string) =>
        lines.find(
          (l) => l.edge.relation === "from_source" && l.edge.source === key,
        );
      const paths: { link: (typeof lines)[number]; reverse: boolean }[] = [];
      if (byId.get(id)!.kind === "anchor") {
        const incoming = lines.filter(
          (l) => l.edge.relation === "from_source" && l.edge.target === id,
        );
        const source =
          incoming.find(
            (l) => byId.get(l.edge.source)?.kind === "source_fact",
          ) || incoming[0];
        if (source) paths.push({ link: source, reverse: false });
      } else if (byId.get(id)!.kind === "derived_metric") {
        const input = lines.find(
          (l) =>
            l.edge.target === id &&
            l.edge.relation === "used_in" &&
            sourceLink(l.edge.source),
        );
        if (input)
          paths.push(
            { link: input, reverse: true },
            { link: sourceLink(input.edge.source)!, reverse: false },
          );
      } else {
        const source = sourceLink(id);
        if (source) paths.push({ link: source, reverse: false });
      }
      for (const { edge, line, tip } of lines) {
        const lit =
          edge.source === id ||
          edge.target === id ||
          paths.some((p) => p.link.edge === edge);
        line.material.color.setHex(lit ? 0x72dfff : 0x5077bf);
        line.material.opacity = lit ? 0.83 : 0.42;
        tip.visible = lit;
      }
      pulse =
        paths.length && !reduce.matches
          ? {
              path: paths.map((p) => ({
                curve: p.link.curve,
                reverse: p.reverse,
              })),
              start: performance.now(),
            }
          : null;
      spark.visible = false;
      const pos = coords.get(id)!,
        screen = pos.clone().project(camera);
      if (
        (first && fromCitation && !pose.current) ||
        Math.abs(screen.x) > 0.7 ||
        Math.abs(screen.y) > 0.65
      ) {
        const delta = pos
          .clone()
          .sub(controls.target)
          .multiplyScalar(first ? 0.2 : 0.52);
        if (reduce.matches) {
          controls.target.add(delta);
          camera.position.add(delta);
          pan = null;
        } else pan = { remaining: delta, last: performance.now() };
      }
      request();
    };
    commands.current = {
      select: highlight,
      fit: overview,
      zoom: (factor) => {
        const v = camera.position.clone().sub(controls.target);
        camera.position
          .copy(controls.target)
          .add(
            v.setLength(THREE.MathUtils.clamp(v.length() * factor, 22, 770)),
          );
        request();
      },
    };
    const pointer = new THREE.Vector2(),
      ray = new THREE.Raycaster();
    let startX = 0,
      startY = 0;
    const hit = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.top) / rect.height) * 2,
      );
      ray.setFromCamera(pointer, camera);
      // Ignore the transparent halo when picking neighboring cells.
      return ray
        .intersectObjects([...dots.values()])
        .find(
          (h) => h.uv && h.uv.distanceTo(new THREE.Vector2(0.5, 0.5)) < 0.28,
        )?.object;
    };
    const findId = (o?: THREE.Object3D) => o?.userData.id || "";
    dots.forEach((d, k) => {
      d.userData.id = k;
    });
    const down = (e: PointerEvent) => {
      startX = e.clientX;
      startY = e.clientY;
      pan = null;
    };
    const move = (e: PointerEvent) => {
      if (e.buttons) return;
      const id = findId(hit(e));
      if (id !== hover) {
        hover = id;
        canvas.style.cursor = id ? "pointer" : "grab";
        request();
      }
    };
    const up = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < 5) {
        const id = findId(hit(e));
        if (id) selectRef.current(byId.get(id)!);
      }
    };
    const leave = () => {
      hover = "";
      request();
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointerleave", leave);
    controls.addEventListener("change", request);
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => {
      pose.current = {
        camera: camera.position.clone(),
        target: controls.target.clone(),
      };
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      commands.current = null;
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", leave);
      dots.forEach((dot) => dot.material.dispose());
      textures.forEach((t) => t.dispose());
      spark.material.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
      lines.forEach(({ line, tip }) => {
        line.geometry.dispose();
        line.material.dispose();
        tip.geometry.dispose();
        tip.material.dispose();
      });
      renderer.dispose();
      canvas.remove();
      layer.replaceChildren();
    };
  }, [graph, fromCitation, unavailable]);
  useEffect(() => {
    commands.current?.select(selected);
  }, [selected, graph, fromCitation]);
  if (unavailable) {
    return (
      <section className="net-fallback" aria-label="Danh sách nút EF-EG">
        <h2>Danh sách nút nguồn</h2>
        <p role="status">
          Trình duyệt không mở được đồ thị 3D. Chọn nút để đọc bằng chứng.
        </p>
        {graph.nodes.map((node) => (
          <button
            key={node.node_id}
            onClick={() => onSelect(node)}
            aria-pressed={node.node_id === selected}
          >
            <strong>{styles[node.kind].name}</strong>
            {nodeLabel(node)}
            {node.detail.page && <small>Trang {node.detail.page}</small>}
          </button>
        ))}
      </section>
    );
  }
  const kinds = Object.keys(styles).filter((k) =>
    graph.nodes.some((n) => n.kind === k),
  ) as (keyof typeof styles)[];
  return (
    <section
      data-testid="graph-canvas"
      className="net-stage"
      ref={host}
      aria-label="Mạng EF-EG 3D"
    >
      <div className="net-labels" ref={overlay} />
      <div className="net-caption">
        <span className="net-indicator" />
        Vùng đang xem <i />{" "}
        <span>
          {graph.nodes.length} nút · {graph.edges.length} cạnh
        </span>
      </div>
      <div className="net-tools">
        <button
          aria-label="Phóng to"
          onClick={() => commands.current?.zoom(0.8)}
        >
          <Plus />
        </button>
        <button
          aria-label="Thu nhỏ"
          onClick={() => commands.current?.zoom(1.25)}
        >
          <Minus />
        </button>
        <button
          title="Vừa khung"
          aria-label="Vừa khung"
          onClick={() => commands.current?.fit()}
        >
          <Focus />
        </button>
      </div>
      <div className="net-foot">
        <div className="net-legend">
          {kinds.map((k) => (
            <span key={k}>
              <b style={{ color: styles[k].color }}>{styles[k].symbol}</b>
              {styles[k].name}
            </span>
          ))}
        </div>
        <span className="net-hint">
          <Rotate3D size={15} /> Kéo để xoay · Cuộn để zoom
        </span>
      </div>
    </section>
  );
}
