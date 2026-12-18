import { apiUrl, type Coverage } from "./documents";

export type ReportPin = { document: string; attempt: string; filing: string };
export type Citation = {
  location?: import("@/lib/evidence").PdfLocation | null;
  report?: ReportPin;
  source_value?: unknown;
  id?: string;
  page_sha256?: string;
  filing: string;
  page: number;
  pointer: string;
  document_id: string;
  snapshot_id: string;
};
export type OutputState = {
  id: string;
  eo: string | number;
  status: string;
  depends_on?: string[];
};
export type Obligation = {
  depends_on?: (string | number)[];
  outputs?: { id: string; depends_on?: string[] }[];
  verified_claims?: { answer?: string; citations?: Citation[] }[];
  id: number | string;
  goal: string;
  needs?: string[];
  retrieved?: string[];
  delivered?: string[];
  status: string;
  reason?: string;
};
export type Proof = {
  eo?: string | number;
  output?: string;
  id: string;
  expression: string;
  display: string;
  value: string;
  unit: string;
};
export type Result = {
  cancelled?: boolean;
  billing_unknown?: boolean;
  coverage?: (Coverage & { document: string })[];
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
export type ReadingSource = {
  number: number;
  name: string;
  company?: string | null;
  period?: string | null;
  scope?: string | null;
  title?: string | null;
  column?: string | null;
  label?: string | null;
  excerpt?: string | null;
};
export type ReadingProof = {
  expression: string;
  display: string;
  operands: Record<
    string,
    {
      label?: string | null;
      role?: string | null;
      column?: string | null;
      value: string;
      scale?: string | null;
      period?: string | null;
      unit?: string | null;
      citation: number;
      citations?: number[];
    }
  >;
};
export type ReadingSection = {
  id: number | string;
  title: string;
  claims: { answer: string; citations: number[] }[];
  proofs: ReadingProof[];
  pending?: string | null;
};
export type Reading = {
  sections: ReadingSection[];
  sources: ReadingSource[];
  limitation?: string | null;
};
export type Feedback = {
  rating: "positive" | "negative";
  category?: string;
  comment?: string;
};
export type Run = {
  scope?: "personal" | "public";
  feedback?: Feedback | null;
  deleted_documents?: string[];
  client_key?: string;
  reading?: Reading | null;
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
export function deletedSource(run: Run, number: number) {
  const ref = run.result?.citations?.[number - 1];
  const primary = run.result?.report;
  const id =
    ref?.report?.document ??
    (ref?.filing === primary?.filing ? primary?.document : undefined) ??
    ref?.document_id ??
    run.document;
  return !!id && !!run.deleted_documents?.includes(id);
}
export type Session = {
  scope?: "personal" | "public";
  updated?: number;
  created?: number;
  reports?: (ReportPin & { coverage?: Coverage })[];
  model?: string;
  id: string;
  title: string;
  document?: string;
  attempt?: string;
};
export type FlowEvent = {
  run_id?: string;
  active_outputs?: string[];
  active_obligations?: (string | number)[];
  outputs?: OutputState[];
  status?: string;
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
  const res = await fetch(apiUrl(path), {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  }).catch(() => {
    throw new Error("Mất kết nối. Vui lòng thử lại.");
  });
  if (res.status === 401 && typeof window !== "undefined")
    window.dispatchEvent(new Event("ft:unauthorized"));
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(
      error?.error?.message ??
        (typeof error?.detail === "string"
          ? error.detail
          : "Không thể thực hiện yêu cầu. Vui lòng thử lại."),
    );
  }
  if (res.status === 204) return undefined as T;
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
export type GraphRun = Pick<Run, "session" | "id" | "reading"> & {
  result: {
    report?: ReportPin | null;
    citations: Pick<Citation, "report" | "page" | "filing">[];
  } | null;
};
export function graphLink(session: string, run: GraphRun, index = 0) {
  const ref = run.result?.citations[index];
  const pin = ref?.report || run.result?.report;
  return `/graph?${new URLSearchParams({
    session,
    run: run.id,
    ...(pin && { document: pin.document, attempt: pin.attempt, filing: pin.filing }),
    ...(ref && { filing: ref.filing, citation: String(index) }),
  })}`;
}
