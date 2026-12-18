"use client";
import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  kinds,
  sectionName,
  type Cloud,
  type Model,
  type CloudNode,
} from "@/lib/cloud";
import { cloudGeometry, palette } from "@/lib/cloud-geometry";

export type Command = "fit" | "reset" | "in" | "out" | "focus" | "cluster";
type Props = {
  data: Cloud;
  overlay: Model;
  selected: string;
  onSelect: (n: CloudNode) => void;
  onFallback: (failed: boolean) => void;
  quality: number;
  motion: boolean;
  spin: boolean;
  command?: { action: Command };
};
const identity = (s: string) => (s.length > 34 ? s.slice(0, 32) + "…" : s);
function mount(host: HTMLDivElement, labels: HTMLDivElement, fail: () => void) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", {
    antialias: false,
    alpha: true,
  });
  if (!context) throw Error("WebGL2");
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
  renderer.debug.onShaderError = () => fail();
  host.prepend(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.2, 5000);
  camera.position.z = 500;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.13;
  controls.minDistance = 14;
  controls.maxDistance = 2000;
  controls.autoRotateSpeed = 0.26;
  const tags = Array.from({ length: 32 }, () => {
    const el = document.createElement("span");
    labels.append(el);
    return el;
  });
  let graph: ReturnType<typeof cloudGeometry> | undefined,
    props: Props | undefined;
  let vertical = false;
  let width = 0,
    height = 0,
    level = 1,
    auto = 1,
    fit = 0,
    raf = 0,
    visible = true,
    hover = "",
    dirty = true,
    last = 0,
    interactive = false;
  let samples = 0,
    slow = 0,
    fast = 0,
    previous = 0,
    clock = 0;
  let tween:
    | { start: number; a: T.Vector3; b: T.Vector3; p: T.Vector3; q: T.Vector3 }
    | undefined;
  const projected: T.Vector3[] = [];
  let ranking: number[] = [];
  const wake = () => {
    dirty = true;
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(paint);
  };
  const configure = () => {
    level = props?.quality === -1 ? auto : (props?.quality ?? 1);
    const ratio = Math.min(window.devicePixelRatio, [0.82, 1.38, 2][level]);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    graph?.quality(level);
    if (graph)
      graph.uniforms.density.value =
        ratio * (width < 520 ? 0.67 : width < 790 ? 0.85 : 1);
    host.dataset.level = String(level);
    wake();
  };
  function frame(points: T.Vector3[]) {
    const box = new T.Box3().setFromPoints(points),
      target = box.getCenter(new T.Vector3());
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(
      78,
      ...points.map(
        (p) =>
          p.z -
          target.z +
          Math.max(
            Math.abs(p.y - target.y) / tan,
            Math.abs(p.x - target.x) / (tan * camera.aspect),
          ) *
            (width < 500 ? 1.2 : 1.12),
      ),
    );
    return { target, distance };
  }
  function move(target: T.Vector3, p: T.Vector3, instant = false) {
    tween = undefined;
    if (instant || !props?.motion) {
      controls.target.copy(target);
      camera.position.copy(p);
    } else
      tween = {
        start: performance.now(),
        a: controls.target.clone(),
        b: target,
        p: camera.position.clone(),
        q: p,
      };
    wake();
  }
  function navigate(action: Command) {
    if (!graph) return;
    const direction = camera.position.clone().sub(controls.target).normalize();
    const dist = controls.getDistance();
    if (action === "in" || action === "out") {
      move(
        controls.target.clone(),
        controls.target
          .clone()
          .addScaledVector(direction, dist * (action === "in" ? 0.72 : 1.4)),
      );
      return;
    }
    const index = graph.lookup.get(props?.selected || "");
    if (action === "focus" && index != null) {
      const target = graph.positions[index];
      move(
        target,
        target
          .clone()
          .addScaledVector(direction, Math.max(55, Math.min(dist, fit * 0.6))),
      );
      return;
    }
    let pts = graph.positions;
    if (action === "cluster" && index != null) {
      const node = graph.nodes[index];
      pts = graph.positions.filter(
        (_, i) =>
          i === index ||
          (node.kind === "company"
            ? graph!.nodes[i].company === node.company
            : graph!.near.has(graph!.nodes[i].id)),
      );
    }
    const { target, distance } = frame(pts);
    const reset = action === "reset" || action === "cluster";
    move(
      target,
      target
        .clone()
        .addScaledVector(
          reset ? new T.Vector3(0, 0, 1) : direction,
          reset
            ? distance
            : Math.max(
                distance,
                (new T.Box3()
                  .setFromPoints(pts)
                  .getBoundingSphere(new T.Sphere()).radius *
                  3.05) /
                  Math.min(1, camera.aspect),
              ),
        ),
    );
  }
  function resize() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (graph && props) {
      if (vertical !== camera.aspect < 0.98) {
        const next = props;
        props = undefined;
        update(next);
        return;
      }
      configure();
      const next = frame(graph.positions).distance;
      if (fit && Math.abs(controls.getDistance() - fit) < fit * 0.12 && !tween)
        camera.position
          .sub(controls.target)
          .multiplyScalar(next / fit)
          .add(controls.target);
      fit = next;
      graph.uniforms.distance0.value = fit;
    }
    wake();
  }
  function mark() {
    if (!graph || !props) return;
    const id = hover || props.selected;
    graph.highlight(id);
    const model = graph;
    function priority(n: CloudNode) {
      return n.id === id
        ? 100
        : n.refs
          ? 90
          : model.sources.has(n.id)
            ? 85
            : n.kind === "company"
              ? 80
              : n.kind === "section"
                ? 65
                : model.near.has(n.id)
                  ? 55
                  : n.kind === "report"
                    ? 45
                    : n.kind === "table"
                      ? 30
                      : n.kind === "source_fact"
                        ? 25
                        : 5;
    }
    ranking = model.nodes
      .map((_, i) => i)
      .sort((a, b) => priority(model.nodes[b]) - priority(model.nodes[a]));
    wake();
  }
  function update(next: Props) {
    const old = props;
    props = next;
    const replaced = old?.data !== next.data || old.overlay !== next.overlay;
    if (replaced) {
      if (graph) {
        scene.remove(graph.group);
        graph.dispose();
      }
      vertical = camera.aspect < 0.98;
      graph = cloudGeometry(next.data, next.overlay, vertical);
      scene.add(graph.group);
      host.dataset.nodes = String(graph.nodes.length);
      host.dataset.edges = String(graph.edges.length);
      hover = "";
      projected.length = 0;
      for (const point of graph.positions) projected.push(point.clone());
      fit = frame(graph.positions).distance;
      graph.uniforms.distance0.value = fit;
      const i = graph.lookup.get(next.selected);
      const center =
        i == null || next.overlay.nodes.length
          ? new T.Vector3()
          : graph.positions[i].clone().multiplyScalar(0.14);
      if (old?.data !== next.data) {
        if (old && next.motion) {
          camera.position.set(0, 0, fit * 1.34);
          controls.target.set(0, 0, 0);
        }
        move(center, new T.Vector3(center.x, center.y, fit), !old);
      }
    }
    if (replaced || old?.quality !== next.quality) configure();
    if (replaced || old?.selected !== next.selected) mark();
    if (old?.command !== next.command && next.command)
      navigate(next.command.action);
    wake();
  }
  function annotate() {
    if (!graph || !props) return;
    const { nodes, positions, near, sources } = graph;
    const zoom = fit / controls.getDistance();
    for (let i = 0; i < positions.length; i++) {
      const p = projected[i].copy(positions[i]).project(camera);
      p.set((1 + p.x) * width * 0.5, (1 - p.y) * height * 0.5, p.z);
    }
    const occupied: number[][] = [];
    const id = hover || props.selected;
    for (const i of ranking) {
      if (
        occupied.length >=
        Math.min(tags.length, (width < 600 ? 7 : 16) + level * 3)
      )
        break;
      const n = nodes[i],
        p = projected[i],
        primary = n.id === id;
      if (
        p.z > 1 ||
        p.z < -1 ||
        p.x < 0 ||
        p.x > width ||
        p.y < 0 ||
        p.y > height
      )
        continue;
      const core = n.kind === "company" || n.kind === "section";
      const important = primary || n.refs || sources.has(n.id);
      if (!important) {
        if (width < 500 && occupied.length >= 6 && !core) continue;
        if (id && !near.has(n.id) && !core) continue;
        if (props.overlay.nodes.length) continue;
        if (
          !core &&
          zoom < 1.24 &&
          !near.has(n.id) &&
          nodes.length > 35 &&
          n.kind !== "table"
        )
          continue;
        if (!core && n.kind !== "report" && occupied.length > 6 && zoom < 1.5)
          continue;
      }
      const title =
        n.kind === "report" && props.data.scope === "company"
          ? String(n.year) +
            " · " +
            (n.origin === "demo"
              ? "Mẫu PDF"
              : n.origin === "upload"
                ? "Tải lên"
                : "Kho")
          : n.kind === "company"
            ? n.ticker || n.label
            : n.kind === "section"
              ? sectionName(n.section || n.label)
              : n.label;
      let text = identity(title);
      if (n.detail?.column && sources.has(n.id))
        text =
          width < 510
            ? n.detail.column
            : n.detail.column + " · " + n.detail.value;
      if (primary && hover) text = kinds[n.kind] + " · " + text;
      const w = Math.min(260, 21 + text.length * (core ? 8.5 : 7.25)),
        h = 24,
        off = primary ? 17 : 12;
      const spots = sourcesOrder();
      function sourcesOrder() {
        const candidates = [
          [p.x + off, p.y - 12],
          [p.x - w - off, p.y - 12],
          [p.x - w / 2, p.y - 39],
          [p.x - w / 2, p.y + 15],
        ];
        if (graph?.sources.has(n.id))
          candidates.unshift(candidates.splice(1, 1)[0]);
        return candidates;
      }
      for (const [x, y] of spots) {
        if (
          x < 2 ||
          x + w > width ||
          y < 0 ||
          y + h > height ||
          occupied.some(
            ([l, t, r, b]) => x < r && x + w > l && y < b && y + h > t,
          )
        )
          continue;
        if (
          !important &&
          !core &&
          n.kind !== "report" &&
          projected.some(
            (v, j) =>
              j !== i &&
              v.x >= x - 4 &&
              v.x <= x + w + 4 &&
              v.y >= y - 3 &&
              v.y <= y + h + 3,
          )
        )
          continue;
        const tag = tags[occupied.length];
        if (tag.textContent !== text) tag.textContent = text;
        tag.style.cssText =
          "transform:translate(" +
          Math.round(x) +
          "px," +
          Math.round(y) +
          "px);max-width:" +
          Math.ceil(w) +
          "px;--hue:" +
          palette[n.kind][0];
        tag.className = primary
          ? "hot"
          : core
            ? "core"
            : important
              ? "trace"
              : "";
        tag.dataset.index = String(i);
        tag.dataset.x = String(Math.round(p.x));
        tag.dataset.y = String(Math.round(p.y));
        occupied.push([x - 3, y - 2, x + w + 3, y + h + 2]);
        break;
      }
    }
    for (let i = occupied.length; i < tags.length; i++)
      tags[i].style.display = "none";
  }
  function paint(now: number) {
    raf = 0;
    if (!visible || document.hidden || !graph || !props) return;
    const elapsed = now - last;
    if (tween) {
      const k = Math.min(1, Math.max(0, (now - tween.start) / 570)),
        f = 1 - (1 - k) ** 3;
      controls.target.lerpVectors(tween.a, tween.b, f);
      camera.position.lerpVectors(tween.p, tween.q, f);
      if (k === 1) tween = undefined;
      dirty = true;
    }
    controls.autoRotate =
      props.spin && props.motion && !hover && !props.selected && !tween;
    const changed = controls.update(Math.min(0.08, elapsed / 1000));
    const moving = interactive || changed || !!tween || dirty;
    if (moving || (props.motion && elapsed >= [80, 48, 32][level])) {
      if (previous && moving && now - previous < 160 && props.quality === -1) {
        const dt = now - previous;
        slow += Number(dt > 30);
        fast += Number(dt < 19);
        if (++samples >= 60) {
          const next =
            slow > 19
              ? Math.max(auto - 1, 0)
              : fast > 55
                ? Math.min(auto + 1, 2)
                : auto;
          if (next !== auto) {
            auto = next;
            configure();
          }
          samples = slow = fast = 0;
        }
      }
      previous = moving ? now : 0;
      if (props.motion) clock += Math.min(75, elapsed) / 1000;
      graph.uniforms.clock.value = clock;
      renderer.render(scene, camera);
      if (moving) annotate();
      dirty = false;
      last = now;
    }
    if ((props.motion || moving) && !raf) raf = requestAnimationFrame(paint);
  }
  function pick(e: PointerEvent) {
    if (!graph) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    let min = e.pointerType === "touch" ? 23 : 13,
      hit: CloudNode | undefined;
    projected.forEach((p, i) => {
      if (p.z < -1 || p.z > 1) return;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < min) {
        min = d;
        hit = graph!.nodes[i];
      }
    });
    return hit;
  }
  let down: PointerEvent | undefined;
  const abort = new AbortController(),
    opt = { signal: abort.signal };
  const leave = () => {
    if (hover) {
      hover = "";
      canvas.style.cursor = "grab";
      mark();
    }
  };
  labels.addEventListener(
    "click",
    (e) => {
      const n = graph?.nodes[Number((e.target as HTMLElement).dataset.index)];
      if (n) props?.onSelect(n);
    },
    opt,
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      down = e.isPrimary ? e : undefined;
      leave();
      tween = undefined;
    },
    opt,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (e.buttons || interactive || e.pointerType === "touch") return;
      const next = pick(e)?.id || "";
      if (next !== hover) {
        hover = next;
        canvas.style.cursor = next ? "pointer" : "grab";
        mark();
      }
    },
    opt,
  );
  canvas.addEventListener("pointerleave", leave, opt);
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (
        down &&
        e.button === 0 &&
        Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6
      ) {
        const n = pick(e);
        if (n) props?.onSelect(n);
      }
      down = undefined;
    },
    opt,
  );
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      fail();
    },
    opt,
  );
  controls.addEventListener("start", () => {
    interactive = true;
    tween = undefined;
    wake();
  });
  controls.addEventListener("end", () => {
    interactive = false;
    wake();
  });
  controls.addEventListener("change", wake);
  document.addEventListener("visibilitychange", wake, opt);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  viewport.observe(host);
  resize();
  return {
    update,
    dispose() {
      abort.abort();
      observer.disconnect();
      viewport.disconnect();
      controls.dispose();
      graph?.dispose();
      renderer.dispose();
      cancelAnimationFrame(raf);
      labels.replaceChildren();
      canvas.remove();
    },
  };
}
export function GraphScene(props: Props) {
  const holder = useRef<HTMLDivElement>(null),
    labels = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof mount> | null>(null);
  const [error, setError] = useState(false);
  const { onFallback } = props;
  useEffect(() => {
    if (error) {
      onFallback(true);
      return;
    }
    try {
      engine.current = mount(holder.current!, labels.current!, () =>
        setError(true),
      );
      onFallback(false);
    } catch {
      queueMicrotask(() => setError(true));
    }
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
  }, [error, onFallback]);
  useEffect(() => {
    engine.current?.update(props);
  }, [props, error]);
  return (
    <div className="cloud-scene" ref={holder} data-testid="graph-canvas">
      <div ref={labels} className="cloud-tags" aria-hidden />
      {error && (
        <div className="cloud-error" role="status">
          Không thể hiển thị đồ thị 3D. Bạn vẫn có thể xem dữ liệu trong danh sách.
          <button onClick={() => setError(false)}>Thử lại 3D</button>
        </div>
      )}
    </div>
  );
}
