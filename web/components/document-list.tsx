"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Files,
  FileText,
  Info,
  ListFilter,
  Paperclip,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { ReportActions } from "./report-actions";
import { EmptyState } from "@/components/ui/empty-state";
import {
  active,
  api,
  stateLabels,
  type DocumentSummary,
} from "@/lib/documents";

type DocumentPage = { items: DocumentSummary[]; total: number; offset: number };
const limit = 20;

function DocumentState({ state }: { state: string }) {
  const Icon = ["completed", "ready"].includes(state)
    ? CheckCircle2
    : ["queued", "processing", "uploaded"].includes(state)
      ? Clock3
      : CircleAlert;
  return (
    <span className="doc-state" data-state={state}>
      <Icon size={15} aria-hidden="true" /> {stateLabels[state] ?? state}
    </span>
  );
}

function searchText(value: string) {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d");
}

export function DocumentList({ session }: { session?: string }) {
  const router = useRouter();
  const sessionQuery = session ? "?session=" + encodeURIComponent(session) : "";
  const [data, setData] = useState<DocumentPage | null>(null);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [selected, select] = useState<string[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const value = await api<DocumentPage>(
          `/documents?offset=${offset}&limit=${limit}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setData(value);
        setError("");
        if (value.items.some(active)) timer = setTimeout(load, 4000);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [offset, reload]);

  async function attach() {
    if (attaching || !selected.length) return;
    setAttaching(true);
    setAttachError("");
    try {
      const target =
        session ||
        (await api<{ id: string }>("/sessions", { method: "POST" })).id;
      await api(`/sessions/${encodeURIComponent(target)}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selected),
      });
      router.push("/chat?session=" + encodeURIComponent(target));
    } catch (e) {
      setAttachError((e as Error).message);
      setAttaching(false);
    }
  }

  function resetFilters() {
    setYear("");
    setQuery("");
  }

  function changePage(next: number) {
    setOffset(next);
    setError("");
    resetFilters();
    document.getElementById("documents-title")?.focus();
  }

  const page = data?.offset === offset ? data : null;
  const paginated = !!data && data.total > limit;
  const text = searchText(query.trim());
  const reports = page?.items.filter((doc) => {
    const title = [doc.filename, doc.stock_ticker, doc.company_name].join(" ");
    return (
      (!year || String(doc.reporting_year) === year) &&
      searchText(title).includes(text)
    );
  });
  const years = [...new Set(page?.items.map((d) => d.reporting_year))].sort(
    (a, b) => (b ?? 0) - (a ?? 0),
  );

  return (
    <section className="report-library" aria-labelledby="documents-title">
      <div className="library-actions" data-active={!!selected.length}>
        <h2 id="documents-title" tabIndex={-1}>
          Báo cáo {data && <span className="doc-count">{data.total}</span>}
        </h2>
        {page && page.items.length > 0 && (
          <div className="library-filters">
            <label className="doc-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                name="report-search"
                autoComplete="off"
                aria-label={
                  paginated ? "Tìm báo cáo trong trang" : "Tìm báo cáo"
                }
                placeholder={
                  paginated ? "Tìm trong trang…" : "Tên tệp, công ty hoặc mã…"
                }
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label className="year-filter">
              <ListFilter size={16} aria-hidden="true" />
              <select
                aria-label={
                  paginated ? "Lọc năm trong trang" : "Lọc năm báo cáo"
                }
                value={year}
                onChange={(event) => setYear(event.target.value)}
              >
                <option value="">Tất cả năm</option>
                {years.map((y) => (
                  <option key={String(y)} value={String(y)}>
                    {y ?? "Chưa rõ năm"}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {!!data?.total && (
          <div className="attach-reports">
            {selected.length > 0 && (
              <button
                className="button clear-selection"
                aria-label="Bỏ chọn tất cả"
                title="Bỏ chọn tất cả"
                disabled={attaching}
                onClick={() => {
                  select([]);
                  setAttachError("");
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
            <button
              className="button primary"
              disabled={!selected.length || attaching}
              onClick={attach}
            >
              <Paperclip size={16} aria-hidden="true" />
              {attaching ? "Đang đính kèm…" : "Đính kèm"}
              {selected.length > 0 && ` (${selected.length})`}
            </button>
          </div>
        )}
      </div>
      {attachError && (
        <p role="alert" className="notice error-message">
          {attachError}
        </p>
      )}
      {(text || year) && (
        <div className="filter-summary">
          <span role="status">
            {reports?.length ?? 0} kết quả {paginated && "trên trang này"}
          </span>
          <button className="text-link" onClick={resetFilters}>
            Xóa bộ lọc
          </button>
        </div>
      )}
      <div className="panel document-list">
        {error ? (
          <div className="list-feedback">
            <p role="alert">{error}</p>
            <button
              className="button"
              onClick={() => {
                setError("");
                setReload(reload + 1);
              }}
            >
              <RotateCw size={16} aria-hidden="true" /> Thử lại
            </button>
          </div>
        ) : !page || !reports ? (
          <p className="list-feedback" role="status">
            Đang tải danh sách…
          </p>
        ) : reports.length === 0 ? (
          <EmptyState
            icon={Files}
            title={
              page.items.length
                ? "Không tìm thấy báo cáo phù hợp"
                : "Chưa có tài liệu nào"
            }
            description={
              page.items.length
                ? "Thử tên tệp khác hoặc xóa bộ lọc năm."
                : "Tải báo cáo PDF đầu tiên lên để theo dõi tiến độ và kiểm tra số liệu."
            }
          />
        ) : (
          <>
            <div className="document-columns" aria-hidden="true">
              <span>Tài liệu</span>
              <span>Năm</span>
              <span>Trạng thái</span>
              <span>Thao tác</span>
            </div>
            <ul>
              {reports.map((doc) => (
                <li
                  className="document-row"
                  key={doc.id}
                  data-selected={selected.includes(doc.id)}
                >
                  <div className="document-identity">
                    <label className="select-document">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${doc.filename}`}
                        checked={selected.includes(doc.id)}
                        disabled={attaching}
                        onChange={(event) => {
                          select(
                            event.target.checked
                              ? [...selected, doc.id]
                              : selected.filter((x) => x !== doc.id),
                          );
                          setAttachError("");
                        }}
                      />
                    </label>
                    <span className="doc-sheet" aria-hidden="true">
                      <FileText size={21} />
                    </span>
                    <Link
                      prefetch={false}
                      href={`/documents/${doc.id}${sessionQuery}`}
                      className="document-filename"
                    >
                      {doc.filename}
                      {doc.company_name && <small>{doc.company_name}</small>}
                    </Link>
                  </div>
                  <span className="doc-year">
                    {doc.reporting_year ?? "Chưa rõ"}
                  </span>
                  <DocumentState state={doc.state} />
                  <div className="doc-links">
                    <Link
                      prefetch={false}
                      href={`/evidence/${doc.id}`}
                      className="text-link"
                    >
                      <BookOpen size={16} aria-hidden="true" /> PDF và bảng
                    </Link>
                    <Link
                      prefetch={false}
                      href={`/documents/${doc.id}${sessionQuery}`}
                      className="icon-action"
                      aria-label={`Thông tin ${doc.filename}`}
                      title="Thông tin tài liệu"
                    >
                      <Info size={17} aria-hidden="true" />
                    </Link>
                    {doc.latest_result &&
                      ["completed", "partial"].includes(doc.state) && (
                        <ReportActions
                          id={doc.id}
                          attempt={doc.latest_result.attempt_id}
                        />
                      )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {paginated && data && (
        <div className="form-actions doc-pagination">
          <button
            className="button"
            disabled={!page || offset === 0}
            onClick={() => changePage(offset - limit)}
          >
            <ChevronLeft size={15} aria-hidden="true" /> Trang trước
          </button>
          <span>
            {offset + 1}–{Math.min(offset + limit, data.total)} / {data.total}
          </span>
          <button
            className="button"
            disabled={!page || offset + limit >= data.total}
            onClick={() => changePage(offset + limit)}
          >
            Trang sau <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
