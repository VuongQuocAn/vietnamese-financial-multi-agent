import test from "node:test";
import assert from "node:assert/strict";
import { arrange, lineage, summarize } from "../lib/cloud.ts";
const graph = {
  scope: "universe",
  nodes: [
    { id: "x", kind: "company", company: "X" },
    { id: "a", kind: "report", company: "X", tables: 2, facts: 0 },
    { id: "b", kind: "report", company: "X", texts: 4 },
  ],
  edges: [],
};
test("derive only measured children, deterministic positions, no mutation", () => {
  const scoped = summarize(graph),
    a = arrange(scoped);
  assert.equal(graph.nodes.length, 3);
  assert.deepEqual(
    scoped.edges.map((e) => e.source),
    ["a", "b"],
  );
  assert.deepEqual(arrange(scoped), a);
  assert.equal(new Set(a.map((p) => p.z)).size, 5);
});
test("directed runtime dependencies follow recorded ordinals only", () => {
  const sections = [
    {
      title: "A",
      proofs: [
        {
          operands: {
            x: { citation: 1 },
            y: { citation: 2 },
            z: { citation: 1 },
          },
          display: "7",
        },
      ],
      claims: [{ citations: [2, 3], answer: "7" }],
    },
  ];
  const overlay = lineage({ 1: "cellB", 0: "cellA" }, sections);
  assert.equal(overlay.nodes.length, 2);
  assert.deepEqual(
    overlay.edges.map((e) => [e.source, e.relation]),
    [
      ["cellA", "operand"],
      ["cellB", "operand"],
      ["cellB", "citation"],
    ],
  );
  assert.equal(lineage({}, sections).nodes.length, 0);
});
test("high degree neighborhood remains finite and spatial", () => {
  const nodes = Array.from({ length: 480 }, (_, i) => ({
    id: String(i),
    kind: "anchor",
  }));
  const edges = nodes.slice(1).map((n) => ({ source: "0", target: n.id }));
  const positions = arrange({ scope: "evidence", nodes, edges });
  assert.ok(positions.every((p) => Number.isFinite(p.x + p.y + p.z)));
  assert.ok(
    Math.max(...positions.map((p) => p.z)) -
      Math.min(...positions.map((p) => p.z)) >
      30,
  );
});
