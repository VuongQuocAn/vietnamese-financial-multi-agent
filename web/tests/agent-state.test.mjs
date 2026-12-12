import { test } from "node:test";
import assert from "node:assert/strict";
import { agentState } from "../lib/agent-state.ts";

test("only a real calculator event animates Calculator", () => {
  const events = [{ stage: "reasoning", phase: "start" }];
  assert.equal(agentState("calculator", events), "idle");
  events.push({ stage: "calculator", phase: "start" });
  assert.equal(agentState("calculator", events), "active");
  assert.equal(agentState("calculator", events, "technical_failure"), "error");
});
test("completion is distinct from approval", () => {
  const event = { stage: "verifier", phase: "end" };
  assert.notEqual(agentState("verifier", [event]), "success");
  assert.equal(
    agentState("verifier", [{ ...event, verdict: { status: "unsupported" } }]),
    "error",
  );
  assert.equal(
    agentState(
      "verifier",
      [{ ...event, verdict: { status: "supported" } }],
      "complete",
    ),
    "success",
  );
  assert.notEqual(
    agentState(
      "verifier",
      [{ ...event, verdict: { status: "supported" } }],
      "partial",
    ),
    "success",
  );
  assert.equal(agentState("final", [], "blocked"), "error");
});
test("a later recovery supersedes the previous stage", () => {
  const events = [
    { stage: "evidence", phase: "end" },
    { stage: "evidence", phase: "start", recovery_rounds: 1 },
  ];
  assert.equal(agentState("evidence", events), "recovery");
  assert.equal(agentState("final", events), "idle");
});
