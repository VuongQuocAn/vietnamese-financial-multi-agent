import assert from "node:assert/strict";
import { test } from "node:test";
import { aiMode, modeSettings } from "../app/admin/contract.ts";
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

test("Owner mode round-trips access switches and rejects unknown mode values", () => {
  assert.deepEqual(modeSettings("owner"), { enabled: true, public_paused: true });
  assert.deepEqual(modeSettings("approved"), { enabled: true, public_paused: false });
  for (const mode of ["off", "owner", "approved"])
    assert.equal(aiMode(modeSettings(mode)), mode);
  for (const invalid of ["", null, "public"])
    assert.equal(aiMode(modeSettings(invalid)), "off");
});

test("OCR distinguishes paid work, blocks unknown sends and stops on pause", () => {
  const doc = { stage: "processing", job: { phase: "extraction", vision_pages: 6 } };
  assert.match(documents.processingLabel(doc), /OCR/);
  assert.equal(documents.active({ stage: "paused" }), false);
  assert.equal(documents.pendingCharge({ state: "uncertain" }), true);
  assert.equal(documents.pendingCharge({ state: "failed", sending: true }), true);
  assert.equal(documents.pendingCharge({ state: "failed", sending: false }), false);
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

test("partial QA requires a published index and names missing PDF pages", () => {
  const coverage = {
    total_pages: 5,
    verified_pages: [1, 3, 4],
    missing_pages: [2, 5],
    partial: true,
  };
  const doc = { stage: "partial", state: "partial", coverage };
  assert.equal(documents.canAsk(doc), false);
  const ready = { ...doc, stage: "ready", qa_ready: true };
  assert.equal(documents.canAsk(ready), true);
  assert.equal(documents.documentState(ready), "partial_ready");
  assert.match(documents.coverageMessage(coverage), /3\/5 .*PDF 2, 5/);
  const full = { ...coverage, partial: false, missing_pages: [] };
  assert.equal(documents.documentState({ ...ready, coverage: full }), "qa_ready");
  assert.equal(documents.coverageMessage(full), "");
});

test("recovery excludes cached, completed, exhausted and unsettled pages", () => {
  const pages = [
    { state: "failed" },
    { state: "completed" },
    { state: "cached" },
    { state: "failed", exhausted: true },
    { state: "failed", error: "strategies_exhausted" },
    { state: "failed", error: "unknown_cost" },
    { state: "uncertain" },
    { state: "failed", sending: true },
    { state: "completed", sending: true },
  ];
  assert.deepEqual(pages.filter(documents.canRetryPage), [pages[0]]);
  assert.equal(documents.pageProgress(pages).done, 2);
});
