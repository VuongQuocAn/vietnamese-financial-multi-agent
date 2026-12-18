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
  stop_requested?: "pause" | "cancel";
  vision_pages?: number;
  id: string;
  operation: "preflight" | "extract";
  phase: string;
  state: string;
  revision: number;
  error: string | { code: string; message: string; retryable: boolean } | null;
  page_errors?: { pdf_page: number; code: string }[];
  summary?: {
    statement_pages: Record<string, number>;
    usable_items?: number;
    evidence_items: number;
  };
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
export type Coverage = {
  total_pages: number;
  verified_pages: number[];
  missing_pages: number[];
  partial: boolean;
};

export function coverageMessage(coverage?: Coverage) {
  if (!coverage?.partial) return "";
  return `Chỉ dùng ${coverage.verified_pages.length}/${coverage.total_pages} trang đã xác minh. Thiếu trang PDF ${coverage.missing_pages.join(", ")}. Số liệu trên các trang này có thể ảnh hưởng đến câu trả lời.`;
}

export type ProcessingPage = {
  attempts?: { strategy: string; error?: string | null }[];
  exhausted?: boolean;
  sending?: boolean;
  warnings?: string[];
  pdf_page: number;
  state: string;
  method?: "native" | "blank" | "vision" | null;
  error?: string | null;
};
export type DocumentSummary = {
  coverage?: Coverage;
  scope?: "personal" | "public";
  display_name?: string;
  size_bytes?: number;
  stage?: string;
  qa_ready?: boolean;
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
  pages?: ProcessingPage[];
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
  ready: "Đã nhận diện thông tin",
  qa_ready: "Sẵn sàng hỏi đáp",
  partial_ready: "Sẵn sàng hỏi đáp một phần",
  paused: "Đã tạm dừng",
  cancelled: "Đã huỷ",
  indexing: "Đang lập chỉ mục",
  needs_confirmation: "Cần xác nhận thông tin",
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
type Status = Pick<DocumentSummary, "state" | "stage" | "qa_ready" | "coverage">;
export function canEditDocument(
  mode: "local" | "user" | "guest",
  doc: Pick<DocumentSummary, "scope"> | null,
) {
  return mode === "local" || (mode === "user" && doc?.scope === "personal");
}
export function canAsk(doc: Status) {
  return doc.stage
    ? doc.stage === "ready" && doc.qa_ready === true
    : ["completed", "partial"].includes(doc.state);
}
export function documentState(doc: Status) {
  if (doc.stage === "ready") {
    if (!canAsk(doc)) return "indexing";
    return doc.coverage?.partial ? "partial_ready" : "qa_ready";
  }
  return doc.stage || doc.state;
}
export function active(doc: Status) {
  return ["queued", "processing", "indexing"].includes(documentState(doc));
}
const phaseLabels: Record<string, string> = {
  inspection: "Đang kiểm tra PDF",
  metadata: "Đang nhận diện thông tin",
  extraction: "Đang đọc các trang PDF",
  validation: "Đang kiểm tra dữ liệu",
  canonical: "Đang chuẩn hoá bằng chứng",
  graph: "Đang dựng đồ thị bằng chứng",
  retrieval: "Đang lập chỉ mục tìm kiếm",
  visualization: "Đang cập nhật Neural Cloud",
};
export function processingLabel(doc: Document) {
  const state = documentState(doc);
  if (state === "processing" && doc.job?.phase === "extraction" && doc.job.vision_pages)
    return "Đang OCR các trang scan";
  return (
    (active(doc) && phaseLabels[doc.job?.phase || ""]) ||
    stateLabels[state] ||
    state
  );
}
export function pendingCharge(page: ProcessingPage) {
  return page.state === "uncertain" || page.sending === true || page.error === "unknown_cost";
}

export function canRetryPage(page: ProcessingPage) {
  return page.state === "failed" && !pendingCharge(page) &&
    !page.exhausted && page.error !== "strategies_exhausted";
}

export function workingPage(page: ProcessingPage) {
  return ["rendering", "extracting", "validating"].includes(page.state);
}
export function pageProgress(pages: ProcessingPage[] = []) {
  return {
    done: pages.filter(
      (p) => ["completed", "cached"].includes(p.state) && !p.error && !pendingCharge(p),
    ).length,
    working: pages.filter(workingPage).length,
    issues: pages.filter(
      (p) => p.state === "failed" || p.state === "uncertain",
    ),
  };
}
// Only explicit public sessions mark requests. Ordinary guests keep the original URLs.
export function apiUrl(path: string) {
  if (typeof document !== "undefined" && document.documentElement.dataset.ftGuest === "true")
    return "/api" + path + (path.includes("?") ? "&" : "?") + "ft_guest=1";
  return "/api" + path;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), { ...init, cache: "no-store" });
  } catch {
    throw new Error("Mất kết nối. Vui lòng thử lại.");
  }
  if (response.status === 401 && typeof window !== "undefined")
    window.dispatchEvent(new Event("ft:unauthorized"));
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.error?.message ??
        (typeof body?.detail === "string" ? body.detail : undefined) ??
        "Không thực hiện được yêu cầu. Vui lòng thử lại.",
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export function turnSignature(
  question: string,
  model: string,
  documentIds: string[],
) {
  return JSON.stringify([question, model, [...documentIds].sort()]);
}
