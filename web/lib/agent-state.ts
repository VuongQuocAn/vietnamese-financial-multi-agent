import type { FlowEvent, Obligation, OutputState } from "./api";

export const agents = [
  ["coordinator", "Điều phối", "Phân tích câu hỏi"],
  ["evidence", "Bằng chứng", "Tìm bảng và đoạn văn"],
  ["reasoning", "Suy luận", "Kết nối dữ kiện"],
  ["calculator", "Tính toán", "Tính từ số liệu gốc"],
  ["verifier", "Xác minh", "Kiểm tra kết luận"],
  ["final", "Trả lời", "Tổng hợp ý đã xác minh"],
] as const;
export type Agent = (typeof agents)[number][0];
export type Phase =
  | "idle"
  | "active"
  | "transfer"
  | "success"
  | "recovery"
  | "error"
  | "review";

export function agentState(
  id: Agent,
  events: FlowEvent[],
  outcome?: string,
): Phase {
  if (id === "final" && outcome)
    return outcome === "complete"
      ? "success"
      : outcome === "partial"
        ? "review"
        : "error";
  const event = events.findLast((e) => e.stage === id);
  if (!event) return "idle";
  if (event.phase === "error") return "error";
  if (event.phase === "start") {
    if (outcome) return outcome === "technical_failure" ? "error" : "review";
    return event.recovery_rounds ? "recovery" : "active";
  }
  if (event.phase !== "end") return "idle";
  if (id === "verifier") {
    const status = (event.verdict as { status?: string } | null)?.status;
    if (status && status !== "supported") return "error";
    if (status !== "supported" || outcome !== "complete") return "review";
  }
  if (!outcome && id === "final") return "review";
  return !outcome && events.at(-1) === event ? "transfer" : "success";
}

export function appendEvent(
  events: FlowEvent[],
  event: FlowEvent,
  run: string,
) {
  if (
    !event ||
    !Number.isSafeInteger(event.seq) ||
    event.seq < 0 ||
    typeof event.stage !== "string" ||
    typeof event.phase !== "string" ||
    (event.run_id && event.run_id !== run)
  )
    return events;
  const index = events.findIndex((e) => e.seq >= event.seq);
  if (index < 0) return [...events, event];
  if (events[index].seq === event.seq) return events;
  return [...events.slice(0, index), event, ...events.slice(index)];
}

// A later event can contain just the EO that was visited. Never borrow a later
// snapshot or the final answer when playing the beginning of a run.
export function snapshot(events: FlowEvent[]) {
  const branches = new Map<Obligation["id"], Obligation>();
  const outputs = new Map<string, OutputState>();
  let starts = 0,
    rounds = 0;
  for (const event of events) {
    if (event.stage === "recovery" && event.phase === "start") starts++;
    rounds = Math.max(rounds, starts, event.recovery_rounds || 0);
    for (const eo of event.obligations ?? []) branches.set(eo.id, eo);
    for (const out of event.outputs ?? []) outputs.set(out.id, out);
  }
  const obligations = [...branches.values()];
  const last = events.at(-1);
  const scope = last?.active_outputs?.length
    ? [
        ...new Set(
          last.active_outputs.flatMap((key) =>
            outputs.has(key) ? [outputs.get(key)!.eo] : [],
          ),
        ),
      ]
    : last?.active_obligations?.length
      ? last.active_obligations
      : last?.obligations?.length === 1
        ? [last.obligations[0].id]
        : [];
  const retrieved = new Set(obligations.flatMap((o) => o.retrieved || [])).size;
  return {
    last,
    scope,
    obligations,
    outputs: [...outputs.values()],
    rounds,
    retrieved,
  };
}
