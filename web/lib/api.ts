export type ReportPin = { document: string; attempt: string; filing: string };
export type Citation = {
  report?: ReportPin;
  source_value?: unknown;
  filing: string;
  page: number;
  pointer: string;
  document_id: string;
  snapshot_id: string;
};
export type Obligation = {
  id: number | string;
  goal: string;
  needs?: string[];
  retrieved?: string[];
  delivered?: string[];
  status: string;
  reason?: string;
};
export type Proof = {
  id: string;
  expression: string;
  display: string;
  value: string;
  unit: string;
};
export type Result = {
  runner?: "hybrid" | "langgraph";
  replay_of?: string;
  detail?: string;
  requested_model?: string;
  report_filename?: string;
  report?: { document: string; attempt: string; filing: string };
  status: string;
  route: string;
  answer: string;
  citations: Citation[];
  calculator_proofs: Proof[];
  published_proofs: string[];
  obligations: Obligation[];
  recovery_rounds: number;
  seconds: number;
  api: { cost_usd: string; usage?: { total_tokens: number } }[];
};
export type Presentation = {
  state: "pending" | "done" | "fallback";
  answer?: string;
};
export type TraceCard = {
  id: number | string;
  needs: string[];
  pending?: string;
  claims: { answer: string; citations: number[] }[];
  missing: string[];
  checks: string[];
  recovery: boolean;
  choices: { answer: string; sources: string[] }[];
  steps: {
    phase: string;
    retrieval: string[];
    context: string[];
    retrieval_count: number;
    context_count: number;
  }[];
  sources: {
    number: number;
    page: number;
    report: string;
    title?: string;
    row?: string[];
    column?: string;
    excerpt?: string;
  }[];
  proofs: {
    expression: string;
    display: string;
    operands: Record<
      string,
      {
        label?: string;
        value?: string;
        period?: string;
        scale?: string;
        unit?: string;
        column?: string;
        role?: string;
      }
    >;
  }[];
};
export type Run = {
  presentation?: Presentation;
  model?: string;
  document?: string;
  id: string;
  session: string;
  question: string;
  resolved: string;
  state: string;
  result: Result | null;
};
export type Session = {
  created?: number;
  reports?: ReportPin[];
  model?: string;
  id: string;
  title: string;
  document?: string;
  attempt?: string;
};
export type FlowEvent = {
  seq: number;
  stage: string;
  phase: string;
  recovery_rounds?: number;
  route?: string;
  obligations?: Obligation[];
  proofs?: Proof[];
  verdict?: unknown;
  time: number;
};
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.detail || `HTTP ${res.status}`);
  }
  return res.json();
}
export const stateLabel = (state: string) =>
  ({
    complete: "Hoàn tất",
    partial: "Trả lời một phần",
    blocked: "Chưa đủ căn cứ",
    technical_failure: "Lỗi kỹ thuật",
    interrupted: "Đã ngắt khi tắt server",
    waiting_document: "Chờ báo cáo",
    running: "Đang xử lý",
    queued: "Đang chờ",
  })[state] || state;
export function graphLink(session: string, run: Run, index = 0) {
  const ref = run.result?.citations[index];
  return `/graph?${new URLSearchParams({ session, run: run.id, ...(ref?.report || run.result?.report), ...(ref ? { filing: ref.filing, citation: String(index) } : {}) })}`;
}
