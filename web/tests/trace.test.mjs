import { test } from "node:test";
import assert from "node:assert/strict";
import { appendEvent, snapshot, agentState } from "../lib/agent-state.ts";
const eo = (id, status = "open") => ({
  id,
  status,
  goal: "Đối chiếu",
  retrieved: ["a", "a", "b"],
});
const e = (seq, stage, phase, extra = {}) => ({ seq, stage, phase, ...extra });
test("merge by run and seq, not arrival time or contiguous numbers", () => {
  let events = [e(23, "reasoning", "start")];
  events = appendEvent(events, e(17, "evidence", "end"), "run");
  assert.deepEqual(
    events.map((x) => x.seq),
    [17, 23],
  );
  assert.equal(appendEvent(events, e(17, "evidence", "end"), "run"), events);
  assert.equal(
    appendEvent(events, e(24, "final", "end", { run_id: "other" }), "run"),
    events,
  );
  assert.equal(appendEvent(events, {}, "run"), events);
});
test("partial snapshots preserve sequential branches, no phantom tool", () => {
  const events = [
    e(2, "coordinator", "end", { obligations: [eo(1), eo(2)] }),
    e(3, "verifier", "end", {
      obligations: [eo(1, "verified")],
      verdict: { status: "supported" },
    }),
    e(7, "evidence", "start", { obligations: [eo(2)] }),
  ];
  const view = snapshot(events);
  assert.equal(view.obligations[0].status, "verified");
  assert.deepEqual(view.scope, [2]);
  assert.equal(view.retrieved, 2);
  assert.equal(agentState("calculator", events), "idle");
  assert.equal(agentState("verifier", events), "review");
});
test("explicit output binding, rejection and distinct recovery attempts", () => {
  const events = [
    e(1, "recovery", "start", { recovery_rounds: 0 }),
    e(2, "recovery", "end", { recovery_rounds: 1 }),
    e(5, "recovery", "start", { recovery_rounds: 1 }),
    e(6, "reasoning", "start", {
      active_outputs: ["x"],
      outputs: [{ id: "x", eo: "b" }],
    }),
  ];
  assert.equal(snapshot(events).rounds, 2);
  assert.deepEqual(snapshot(events).scope, ["b"]);
  assert.equal(
    agentState(
      "verifier",
      [e(9, "verifier", "end", { verdict: { status: "rejected" } })],
      "complete",
    ),
    "error",
  );
});

import { diagram } from "../lib/diagram.ts";
test("recovery preserves distinct returns but only one moving edge", () => {
  const events = [
    e(1, "evidence", "end", { obligations: [eo(1)] }),
    e(2, "reasoning", "start"),
    e(3, "verifier", "end"),
  ];
  for (const next of ["evidence", "reasoning"]) {
    events.push(
      e(events.length + 1, "recovery", "start"),
      e(events.length + 2, "recovery", "end"),
      e(events.length + 3, next, "start", { obligations: [eo(1)] }),
    );
    for (const vertical of [true, false]) {
      const { edges } = diagram(
        snapshot(events),
        events,
        undefined,
        {},
        false,
        vertical,
      );
      assert.equal(edges.filter((l) => l.kind === "moving").length, 1);
    }
    events.push(e(events.length + 1, "verifier", "end"));
  }
  const { edges } = diagram(
    snapshot(events),
    events,
    "blocked",
    {},
    false,
    false,
  );
  assert.equal(edges.filter((l) => l.kind === "return").length, 3);
});
