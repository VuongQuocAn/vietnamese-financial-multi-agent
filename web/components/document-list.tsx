"use client";

import { useEffect, useState } from "react";
import { WorkspaceLink as Link } from "@/components/account";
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
  LockKeyhole,
  Globe2,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { ManageItem } from "./manage-item";
import { useAccount } from "./account";
import { ReportActions } from "./report-actions";
import { EmptyState } from "@/components/ui/empty-state";
import {
  active,
  canAsk,
  documentState,
  api,
  stateLabels,
  type DocumentSummary,
} from "@/lib/documents";

type DocumentPage = { items: DocumentSummary[]; total: number; offset: number };

function DocumentState({ state }: { state: string }) {
  const Icon = ["completed", "ready", "qa_ready"].includes(state)
    ? CheckCircle2
    : ["queued", "processing", "indexing", "uploaded"].includes(state)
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

export function DocumentList({
  session,
  initialLibrary,
}: {
  session?: string;
  initialLibrary?: string;
}) {
  const { mode, openLogin, refreshAccount } = useAccount();
  const [library, setLibrary] = useState(
    mode === "guest"
      ? "public"
      : initialLibrary === "personal" || initialLibrary === "public"
        ? initialLibrary
        : "all",
  );
  const limit = mode === "local" ? 20 : 100;
  const criteria = mode === "local" ? "" : "&library=" + library;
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
  const [company, setCompany] = useState("");
  const [year, setYear] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const value = await api<DocumentPage>(
          `/documents?offset=${offset}&limit=${limit}` + criteria,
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
  }, [offset, reload, criteria, limit]);
  async function changeDocument(id: string, display_name?: string) {
    await api(
      "/documents/" + encodeURIComponent(id),
      display_name
        ? {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ display_name }),
          }
        : { method: "DELETE" },
    );
    if (!display_name) {
      select((old) => old.filter((x) => x !== id));
      if (offset && data?.items.length === 1) setOffset(offset - limit);
      void refreshAccount();
    }
    setReload((n) => n + 1);
  }
  function switchLibrary(value: string) {
    if (mode === "guest" && value === "personal") return openLogin();
    if (value === library) return;
    setData(null);
    setLibrary(value);
    setError("");
    setOffset(0);
    resetFilters();
    const url = new URL(window.location.href);
    url.searchParams.set("library", value);
    window.history.replaceState(null, "", url);
  }

  async function attach() {
    if (mode === "guest") return openLogin();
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
    setCompany("");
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
    const title = [
      doc.display_name,
      doc.filename,
      doc.stock_ticker,
      doc.company_name,
    ].join(" ");
    return (
      (!company || (doc.company_name || doc.stock_ticker) === company) &&
      (!year || String(doc.reporting_year) === year) &&
      searchText(title).includes(text)
    );
  });
  const companies = [
    ...new Set(
      page?.items
        .map((doc) => doc.company_name || doc.stock_ticker)
        .filter((x): x is string => !!x),
    ),
  ].sort((a, b) => a.localeCompare(b, "vi"));
  const years = [...new Set(page?.items.map((d) => d.reporting_year))].sort(
    (a, b) => (b ?? 0) - (a ?? 0),
  );

  return (
    <section className="report-library" aria-labelledby="documents-title">
      {mode !== "local" && (
        <div
          className="library-scope"
          role="group"
          aria-label="Phạm vi thư viện"
        >
          {mode === "user" && (
            <button
              aria-pressed={library === "all"}
              onClick={() => switchLibrary("all")}
            >
              Tất cả
            </button>
          )}
          <button
            aria-pressed={library === "public"}
            onClick={() => switchLibrary("public")}
          >
            <Globe2 size={16} /> Công khai
          </button>
          <button
            aria-pressed={library === "personal"}
            onClick={() => switchLibrary("personal")}
          >
            <LockKeyhole size={15} /> Tài liệu của tôi
          </button>
        </div>
      )}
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
            {mode !== "local" && (
              <label className="year-filter company-filter">
                <select
                  aria-label="Lọc doanh nghiệp"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                >
                  <option value="">Doanh nghiệp</option>
                  {companies.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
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
        {(!!data?.total || !!selected.length) && (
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
              disabled={(mode !== "guest" && !selected.length) || attaching}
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
      {(text || year || company) && (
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
                : library === "personal"
                  ? "Bạn chưa tải lên tài liệu nào"
                  : "Chưa có tài liệu nào"
            }
            description={
              page.items.length
                ? "Thử tên tệp khác hoặc xóa bộ lọc năm."
                : library === "public"
                  ? "Chưa có báo cáo công khai trong thư viện."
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
                          if (mode === "guest") return openLogin();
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
                      {doc.display_name || doc.filename}
                      {mode !== "local" && doc.scope && (
                        <small>
                          {doc.scope === "personal" ? "Cá nhân" : "Công khai"}
                          {doc.size_bytes != null &&
                            " · " +
                              (doc.size_bytes / 1048576).toLocaleString(
                                "vi-VN",
                                { maximumFractionDigits: 2 },
                              ) +
                              " MB"}
                        </small>
                      )}
                      {doc.company_name && <small>{doc.company_name}</small>}
                    </Link>
                  </div>
                  <span className="doc-year">
                    {doc.reporting_year ?? "Chưa rõ"}
                  </span>
                  <DocumentState state={documentState(doc)} />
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
                    {doc.latest_result && canAsk(doc) && (
                      <ReportActions
                        scope={doc.scope}
                        id={doc.id}
                        attempt={doc.latest_result.attempt_id}
                      />
                    )}
                    {mode === "user" && doc.scope === "personal" && (
                      <ManageItem
                        kind="tài liệu"
                        name={doc.display_name || doc.filename}
                        disabled={attaching}
                        change={(name) => changeDocument(doc.id, name)}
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
