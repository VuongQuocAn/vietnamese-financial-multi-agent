import * as T from "three";
import {
  arrange,
  seed,
  type Cloud,
  type CloudNode,
  type Kind,
  type Model,
} from "./cloud";

// RGB in display space. Shape codes are shared by the legend and point shader.
export const palette: Record<Kind, [string, number, number]> = {
  company: ["#43f5db", 18, 0],
  report: ["#81a9ff", 11, 1],
  section: ["#71e3ff", 14, 0],
  table: ["#ffc468", 11, 2],
  text: ["#b5a0ff", 7, 0],
  anchor: ["#739cff", 7, 1],
  source_fact: ["#45f4d1", 10, 0],
  derived_metric: ["#ffc064", 12, 1],
  group: ["#9fcfff", 6, 0],
  proof: ["#ffa456", 16, 2],
  claim: ["#ff92dc", 15, 1],
};
const vertex = `
attribute vec3 tint;
attribute float state;
attribute vec3 style;
varying vec3 rgb;
varying float emphasis;
varying vec3 config;
varying float fade;
uniform float density;
uniform float distance0;
void main(){
 vec4 eye=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*eye;
 float z=clamp(distance0/max(1.,-eye.z),0.55,2.2);
 fade=clamp(z*.82,.27,1.);
 rgb=tint; emphasis=state; config=style;
 gl_PointSize=density*(style.y<0.?style.x:style.x*4.)*sqrt(z)*(state>1.5?1.35:1.);
}`;
const head = `
varying vec3 rgb;
varying float emphasis;
varying vec3 config;
varying float fade;
uniform float clock;
`;
const dots =
  head +
  `
void main(){
 vec2 uv=abs(gl_PointCoord-.5)*2.;
 float r=length(uv);
 if(r>1.)discard;
 if(config.y<0.){
 float glint=.74+.26*sin(config.z+clock*.85);
 gl_FragColor=vec4(rgb,(1.-r)*glint*fade*(emphasis<0.?.07:.5));
 return;
 }
 float d=config.y<.5?r:config.y<1.5?(uv.x+uv.y)*.82:max(uv.x,uv.y);
 float core=1.-smoothstep(.185,.26,d);
 float halo=pow(1.-r,3.)*.84;
 float ring=abs(d-.365);
 float rim=(1.-smoothstep(.01,.036,ring))*(emphasis>1.5?1.:config.x>=14.?.74:0.);
 vec3 color=mix(rgb,vec3(1.),.83*(1.-smoothstep(.04,.175,d)));
 float power=(emphasis<0.?.24:emphasis>.5?1.18:.35+.65*fade);
 gl_FragColor=vec4(color,(core+halo+rim)*power);
}`;
const fibers =
  head +
  `
void main(){
 float t=config.x;
 float light=0.;
 if(emphasis>=0.&&config.z>0.&&config.z<2.5){
 float u=fract(clock*.21+config.y);
 float d=config.z>1.5?t-u:abs(t-.5)-u*.5;
 light=exp(-d*d*290.);
 }
 float alpha=emphasis<0.?.071:emphasis>.5?.89:(.26+.18*fade);
 if(config.z<0.)alpha*=.35;
 if(config.z>2.5)alpha*=.44;
 gl_FragColor=vec4(mix(rgb,vec3(1.),light*.65),alpha+light*.48);
}`;

export function cloudGeometry(data: Cloud, overlay: Model, vertical = false) {
  const group = new T.Group();
  const nodes = [...data.nodes, ...overlay.nodes];
  const edges = [...data.edges, ...overlay.edges];
  const lookup = new Map(nodes.map((n, i) => [n.id, i]));
  const positions = arrange(data).map((p) => new T.Vector3(p.x, p.y, p.z));
  const sources = new Set(Object.values(data.citation_map || {}));
  const runtime = overlay.nodes.length > 0;
  // Reserve space around cited endpoints. Decorative positions have no IDs.
  if (runtime) {
    let i = 0;
    for (const n of data.nodes) {
      if (sources.has(n.id))
        positions[lookup.get(n.id)!].set(
          -58,
          ((sources.size - 1) / 2 - i++) * 40,
          45,
        );
    }
    overlay.nodes.forEach((_, j) =>
      positions.push(
        new T.Vector3(
          54 + (j % 2) * 30,
          ((overlay.nodes.length - 1) / 2 - j) * 32,
          44 - j * 6,
        ),
      ),
    );
  }
  if (data.scope === "universe") for (const p of positions) p.x *= 1.45;
  if (vertical) for (const p of positions) p.set(-p.y, p.x, p.z);
  const bounds = new T.Box3().setFromPoints(positions);
  const center = bounds.getCenter(new T.Vector3());
  positions.forEach((p) => p.sub(center));
  const uniforms = {
    clock: { value: 0 },
    density: { value: 1 },
    distance0: { value: 300 },
  };
  const layers: {
    geometry: T.BufferGeometry;
    material: T.ShaderMaterial;
    indices: number[];
  }[] = [];
  function batch(lines = false) {
    const xyz: number[] = [],
      colors: number[] = [],
      styles: number[] = [],
      indices: number[] = [];
    const geometry = new T.BufferGeometry();
    function push(
      p: T.Vector3,
      c: T.Color,
      a: number,
      b: number,
      d: number,
      index: number,
    ) {
      xyz.push(p.x, p.y, p.z);
      colors.push(c.r, c.g, c.b);
      styles.push(a, b, d);
      indices.push(index);
    }
    function finish() {
      for (const [key, list] of Object.entries({
        position: xyz,
        tint: colors,
        style: styles,
      }))
        geometry.setAttribute(key, new T.Float32BufferAttribute(list, 3));
      geometry.setAttribute(
        "state",
        new T.BufferAttribute(new Float32Array(indices.length), 1),
      );
      const material = new T.ShaderMaterial({
        uniforms,
        vertexShader: vertex,
        fragmentShader: lines ? fibers : dots,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: T.AdditiveBlending,
      });
      const obj = lines
        ? new T.LineSegments(geometry, material)
        : new T.Points(geometry, material);
      obj.frustumCulled = false;
      group.add(obj);
      layers.push({ geometry, material, indices });
    }
    return { push, finish, geometry, indices };
  }
  const stars = batch(),
    points = batch(),
    arcs = batch(true);
  const color = (n: CloudNode) =>
    new T.Color(palette[n.group || n.kind][0]).convertLinearToSRGB();
  const colors = nodes.map(color);
  let salt = 712818;
  function rand() {
    salt = (Math.imul(1664525, salt) + 1013904223) >>> 0;
    return salt / 4294967296;
  }
  const jitter = new T.Vector3();
  function dust(p: T.Vector3, c: T.Color, r: number, index: number) {
    const offset = jitter
      .set(rand() - 0.5, rand() - 0.5, rand() - 0.5)
      .multiplyScalar(r)
      .add(p);
    stars.push(offset, c, 1.1 + rand() * 2.4, -1, rand() * 6.28, index);
  }
  nodes.forEach((n, i) => {
    const [, size, shape] = palette[n.kind];
    const p = positions[i],
      c = colors[i];
    points.push(p, c, size, n.group ? palette[n.group][2] : shape, 0, i);
  });
  const segments = data.edges.length > 550 ? 6 : 14;
  const curve = new T.Vector3(),
    last = new T.Vector3(),
    tint = new T.Color();
  edges.forEach(({ source, target, relation }, index) => {
    const i = lookup.get(source),
      j = lookup.get(target);
    if (i == null || j == null) return;
    const a = positions[i],
      b = positions[j],
      v = b.clone().sub(a),
      length = v.length();
    const s = seed(source + target + relation);
    const normal = new T.Vector3(-v.y, v.x, (s - 0.5) * length)
      .normalize()
      .multiplyScalar(Math.min(23, length * 0.31));
    const trace = index >= data.edges.length;
    const strands = data.scope === "evidence" || edges.length > 520 ? 1 : 2;
    for (let strand = 0; strand < strands; strand++) {
      const effect = strand
        ? -1
        : trace
          ? 2
          : data.scope === "evidence" && edges.length > 65
            ? 3
            : s < 0.29
              ? 1
              : 0;
      for (let k = 0; k <= segments; k++) {
        const t = k / segments,
          bend =
            Math.sin(Math.PI * t) *
            (0.55 * Math.sin(5 * t + 6 * s) + s - 0.5 + strand * 0.21);
        curve.copy(a).lerp(b, t).addScaledVector(normal, bend);
        tint.copy(colors[i]).lerp(colors[j], t);
        if (trace) tint.copy(colors[j]);
        if (k) {
          arcs.push(last, tint, (k - 1) / segments, s, effect, index);
          arcs.push(curve, tint, t, s, effect, index);
        }
        if (!strand && edges.length < 480)
          for (let h = 0; h < 2; h++) dust(curve, tint, 1 + rand() * 6, i);
        last.copy(curve);
      }
    }
  });
  for (let pass = 0; pass < 80; pass++)
    nodes.forEach((n, i) => {
      const big =
        n.kind === "company" || n.kind === "section" || n.kind === "report";
      if (pass < (big ? 80 : 9))
        dust(positions[i], colors[i], (big ? 38 : 15) * rand() ** 1.4 + 2, i);
    });
  stars.finish();
  arcs.finish();
  points.finish();
  const near = new Set<string>();
  function highlight(id: string) {
    near.clear();
    const focus = id || runtime;
    const lineStates = edges.map(({ source, target }, i) => {
      const hit = source === id || target === id;
      if (hit) {
        near.add(source);
        near.add(target);
      }
      return hit || i >= data.edges.length ? 1 : focus ? -1 : 0;
    });
    const states = nodes.map((n) =>
      n.id === id
        ? 2
        : near.has(n.id) || (runtime && (sources.has(n.id) || n.refs))
          ? 1
          : focus
            ? -1
            : 0,
    );
    for (const { geometry, indices } of layers) {
      const values = geometry === arcs.geometry ? lineStates : states;
      const attr = geometry.getAttribute("state");
      for (let i = 0; i < indices.length; i++)
        attr.array[i] = values[indices[i]];
      attr.needsUpdate = true;
    }
  }
  function quality(level: number) {
    stars.geometry.setDrawRange(
      0,
      Math.floor(stars.indices.length * [0.21, 0.64, 1][level]),
    );
  }
  function dispose() {
    for (const l of layers) {
      l.geometry.dispose();
      l.material.dispose();
    }
  }
  return {
    group,
    nodes,
    edges,
    positions,
    lookup,
    near,
    sources,
    quality,
    uniforms,
    highlight,
    dispose,
  };
}
