import assert from "node:assert/strict";
import { test } from "node:test";
import * as documents from "../lib/documents.ts";
import * as evidence from "../lib/evidence.ts";

test("extraction is not readiness, indexing must keep polling", () => {
  const doc = { state: "completed", stage: "indexing", qa_ready: false };
  assert.equal(documents.active(doc), true);
  assert.equal(documents.canAsk(doc), false);
  assert.equal(documents.canAsk({ ...doc, stage: "ready" }), false);
  assert.equal(
    documents.canAsk({ ...doc, stage: "ready", qa_ready: true }),
    true,
  );
  assert.equal(documents.canAsk({ state: "completed" }), true);
});

test("parallel progress counts completed and cached pages once, excluding uncertain calls", () => {
  const pages = [
    "cached",
    "extracting",
    "failed",
    "completed",
    "validating",
    "uncertain",
  ].map((state, i) => ({ pdf_page: 6 - i, state }));
  const { done, working, issues } = documents.pageProgress(pages);
  assert.equal(done, 2);
  assert.equal(working, 2);
  assert.deepEqual(
    issues.map((p) => p.pdf_page),
    [4, 1],
  );
});

test("page-only or malformed PDF anchors never mark a cell", () => {
  const cell = { level: "cell", bbox: [0.25, 0.5, 0.5, 0.75] };
  assert.deepEqual(evidence.pdfHighlight(cell), {
    left: "25%",
    top: "50%",
    width: "25%",
    height: "25%",
  });
  assert.equal(evidence.pdfHighlight({ ...cell, level: "page" }), null);
  for (const bbox of [
    [0, 0.1, 0.4, 1.1],
    [0.5, 0.5, 0.1, 0.8],
    [0, 0, 0, 1],
    [0, 0, 1, NaN],
  ])
    assert.equal(evidence.pdfHighlight({ ...cell, bbox }), null);
  assert.equal(evidence.pdfHighlight(null), null);
});

test("retry keeps the operation key once an uploaded attachment is in the session", () => {
  const before = documents.turnSignature("A?", "model", ["a", "b"]);
  assert.equal(documents.turnSignature("A?", "model", ["b", "a"]), before);
  assert.notEqual(documents.turnSignature("A?", "model", ["a"]), before);
  assert.notEqual(documents.turnSignature("B?", "model", ["a", "b"]), before);
});
