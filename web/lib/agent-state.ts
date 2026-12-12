import type { FlowEvent } from "./api";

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
