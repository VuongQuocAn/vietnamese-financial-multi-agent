export type Period = {
  value: string;
  type:
    | "as_of"
    | "fiscal_year"
    | "fiscal_year_end"
    | "date_range"
    | "quarter"
    | "year_to_month";
};
export type MetadataValues = {
  company_name: string | null;
  stock_ticker: string | null;
  reporting_year: number | null;
  reporting_period: Period | null;
  reporting_scope: "separate" | "consolidated" | null;
};
export type Candidate = {
  value: string | number | Period;
  raw_text: string;
  sources: { pdf_page: number; content_id: string }[];
};
export type Suggestion = {
  status: "resolved" | "uncertain" | "unresolved";
  candidates: Candidate[];
  issues: string[];
};
export type Job = {
  id: string;
  operation: "preflight" | "extract";
  phase: string;
  state: string;
  revision: number;
  error: string | { code: string; message: string; retryable: boolean } | null;
  page_errors?: { pdf_page: number; code: string }[];
  summary?: { statement_pages: Record<string, number>; usable_items?: number; evidence_items: number };
  progress: {
    preflight?: { completed_pages: number; total_pages: number };
    discovery?: { completed_pages: number; total_pages: number };
    extraction?: {
      completed_pages: number;
      selected_pages: number;
      valid_pages: number;
      invalid_pages: number;
    } | null;
  };
};
export type DocumentSummary = {
  id: string;
  filename: string;
  state: string;
  metadata_revision: number;
  company_name: string | null;
  stock_ticker: string | null;
  reporting_year: number | null;
  latest_result?: { attempt_id: string; metadata_revision: number } | null;
};
export type Document = DocumentSummary & {
  content_id: string;
  page_count: number;
  extraction_warnings?: { page: number; issues: string[] }[];
  size_bytes: number;
  metadata: {
    values: MetadataValues;
    suggestions: Record<keyof MetadataValues, Suggestion>;
    confirmed: boolean;
    accepted: boolean;
    acceptance_origin: "auto" | "user" | null;
    edits: { field: string; origin: string }[];
    preflight: {
      analyzed_pages: number[];
      batches?: { error?: string | null }[];
      stop_reason: string | null;
      issues: string[];
    } | null;
  };
  job: Job | null;
};
export const stateLabels: Record<string, string> = {
  uploaded: "Đã tải lên",
  queued: "Đang chờ xử lý",
  processing: "Đang phân tích tài liệu",
  needs_metadata: "Cần bổ sung thông tin",
  ready: "Sẵn sàng",
  failed: "Xử lý thất bại",
  completed: "Đã trích xuất số liệu",
  partial: "Đã có kết quả một phần",
  interrupted: "Đã gián đoạn",
};
export const fieldLabels: Record<keyof MetadataValues, string> = {
  company_name: "Tên công ty",
  stock_ticker: "Mã chứng khoán (không bắt buộc)",
  reporting_year: "Năm báo cáo",
  reporting_period: "Kỳ báo cáo",
  reporting_scope: "Phạm vi báo cáo",
};
export function displayValue(value: Candidate["value"]) {
  if (typeof value === "object") return value.value;
  if (value === "separate") return "Riêng lẻ";
  if (value === "consolidated") return "Hợp nhất";
  return String(value);
}
export function active(doc: { state: string }) {
  return ["queued", "processing"].includes(doc.state);
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, cache: "no-store" });
  } catch {
    throw new Error("Không kết nối được backend. Vui lòng thử lại.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.error?.message ?? "Không thực hiện được yêu cầu. Vui lòng thử lại.",
    );
  }
  return response.json();
}
