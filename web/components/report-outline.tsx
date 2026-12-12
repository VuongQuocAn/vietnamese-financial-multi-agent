"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  FileText,
  Layers3,
  Table2,
  Search,
} from "lucide-react";
import { tableName } from "./graph-scene";

export type Entry = {
  node: string;
  kind: "table" | "text";
  section: string;
  page: number;
  block: number;
  title: string;
  excerpt: string;
};
export type Directory = {
  entries: Entry[];
  total_nodes: number;
  total_edges: number;
};
export function entryLabel(e: Entry) {
  return (
    e.title || (e.kind === "table" ? "Bảng" : "Đoạn văn") + " · Trang " + e.page
  );
}
export function sectionLabel(s: string) {
  return tableName(s) || s;
}
function pageList(items: Entry[]) {
  const pages = [...new Set(items.map((e) => e.page))];
  const ranges: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    let end = i;
    while (end + 1 < pages.length && pages[end + 1] === pages[end] + 1) end++;
    ranges.push(end === i ? String(pages[i]) : pages[i] + "–" + pages[end]);
    i = end;
  }
  return ranges.join(", ");
}
export function ReportOutline({
  directory,
  report,
  section,
  href,
}: {
  directory: Directory;
  report: string;
  section: string;
  href: (section: string, node?: string) => string;
}) {
  const sections = [...new Set(directory.entries.map((e) => e.section))];
  const [search, setSearch] = useState("");
  const fold = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .trim();
  const query = fold(search);
  const visible = directory.entries.filter(
    (e) =>
      (!section || e.section === section) &&
      (!query ||
        fold(
          [
            sectionLabel(e.section),
            entryLabel(e),
            e.excerpt,
            "Trang " + e.page,
          ].join(" "),
        ).includes(query)),
  );
  return (
    <div className={section ? "atlas atlas-section" : "atlas"}>
      <section className="atlas-map">
        <div className="atlas-kicker">
          <Layers3 size={16} /> Toàn báo cáo
        </div>
        <h2>{report}</h2>
        <p className="atlas-count">
          {sections.length} phần <i />{" "}
          {directory.total_nodes.toLocaleString("vi-VN")} nút EF-EG <i />{" "}
          {directory.total_edges.toLocaleString("vi-VN")} cạnh
        </p>
        <div className="atlas-grid">
          {sections.map((s) => {
            const items = directory.entries.filter((e) => e.section === s);
            const tables = items.filter((e) => e.kind === "table").length;
            const name = sectionLabel(s);
            const pages = pageList(items);
            const isPage = s === "Trang " + pages;
            const title = isPage
              ? items.find((e) => e.title)?.title ||
                items[0].excerpt ||
                entryLabel(items[0])
              : name.split(" · ").slice(1).join(" · ") || name;
            return (
              <Link
                className="atlas-card"
                key={s}
                aria-current={s === section ? "page" : undefined}
                href={href(s)}
                scroll={false}
              >
                <div>
                  <span>{s}</span>
                  <ArrowUpRight size={18} />
                </div>
                <span className="atlas-pages" aria-hidden="true">
                  {[...new Set(items.map((e) => e.page))].map((p, i) => (
                    <i
                      key={p}
                      style={{
                        right: Math.min(i, 15) * 4,
                        bottom: Math.min(i, 15) * 1.8,
                      }}
                    />
                  ))}
                </span>
                <strong title={title}>{title}</strong>
                {!isPage && <small>Trang {pages}</small>}
                <footer>
                  <Table2 size={13} />
                  {tables} bảng <FileText size={13} />
                  {items.length - tables} văn bản
                </footer>
              </Link>
            );
          })}
        </div>
      </section>
      <aside className="atlas-directory">
        <header>
          <BookOpen size={19} />
          <h2>{section ? sectionLabel(section) : "Mục lục báo cáo"}</h2>
        </header>
        <label className="atlas-search">
          <Search size={17} />
          <input
            type="search"
            aria-label={section ? "Tìm trong phần" : "Tìm trong báo cáo"}
            placeholder="Tìm nội dung, trang…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {query && (
          <p role="status">
            {visible.length
              ? visible.length + " mục phù hợp"
              : "Không có mục phù hợp."}
          </p>
        )}
        {section || query ? (
          [...new Set(visible.map((e) => e.page))].map((page) => {
            const pageEntries = visible.filter((e) => e.page === page);
            function list(items: Entry[]) {
              return items.map((e) => (
                <Link
                  key={e.node}
                  href={href(e.section, e.node)}
                  scroll={false}
                >
                  {e.kind === "table" ? (
                    <Table2 size={16} />
                  ) : (
                    <FileText size={16} />
                  )}
                  <span>
                    <strong>{entryLabel(e)}</strong>
                    <small>
                      {e.excerpt || (e.kind === "table" ? "Bảng" : "Văn bản")} ·
                      Khối {e.block + 1}
                    </small>
                  </span>
                  <ArrowUpRight size={14} />
                </Link>
              ));
            }
            const tables = pageEntries.filter((e) => e.kind === "table"),
              texts = pageEntries.filter((e) => e.kind === "text");
            return (
              <section key={page}>
                {section !== "Trang " + page && <h3>Trang {page}</h3>}
                {list(tables)}
                {tables.length > 0 && texts.length > 0 ? (
                  <details>
                    <summary>Văn bản trên trang ({texts.length})</summary>
                    {list(texts)}
                  </details>
                ) : (
                  list(texts)
                )}
              </section>
            );
          })
        ) : (
          <>
            <p>Mở từng phần để chọn trang</p>
            {sections.map((s) => {
              const entries = directory.entries.filter((e) => e.section === s);
              return (
                <details className="atlas-pages-index" key={s}>
                  <summary>
                    {sectionLabel(s)}
                    <small>
                      {s === "Trang " + pageList(entries)
                        ? entries.length + " mục"
                        : "Trang " + pageList(entries)}
                    </small>
                  </summary>
                  {[...new Set(entries.map((e) => e.page))].map((page) => {
                    const pageEntries = entries.filter((e) => e.page === page);
                    const first =
                      pageEntries.find((e) => e.kind === "table") ||
                      pageEntries[0];
                    return (
                      <Link
                        key={page}
                        href={href(s, first.node)}
                        scroll={false}
                      >
                        <span>
                          <strong>Trang {page}</strong>
                          <small>{entryLabel(first)}</small>
                        </span>
                        <ArrowUpRight size={14} />
                      </Link>
                    );
                  })}
                </details>
              );
            })}
          </>
        )}
      </aside>
    </div>
  );
}
