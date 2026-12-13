"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/documents";
import {
  type EvidencePage,
  type PdfLocation,
  type SourcePage,
  groupEvidence,
} from "@/lib/evidence";
import { FinancialTable } from "./financial-table";
import { type EvidenceSelection } from "./source-details";

function PageSource({
  source,
  page,
  onOpenPage,
}: {
  source: SourcePage;
  page: number;
  onOpenPage: (location?: PdfLocation) => void;
}) {
  const [picked, setPicked] = useState("");
  const tables = source.blocks.flatMap((b, index) =>
    b.table
      ? [
          {
            ...b.table,
            columns: b.table.display_columns ?? b.table.columns,
            index,
          },
        ]
      : [],
  );
  const text = source.blocks.flatMap((b, i) =>
    b.text ? [{ line: b.text, pointer: `/blocks/${i}/text` }] : [],
  );
  function open(pointer: string) {
    setPicked(pointer);
    onOpenPage(source.locations?.[pointer]);
  }
  const paragraphs = text.map(({ line, pointer }) =>
    source.locations?.[pointer] ? (
      <button
        key={pointer}
        className="text-source"
        aria-pressed={picked === pointer}
        onClick={() => open(pointer)}
      >
        {line}
      </button>
    ) : (
      <p key={pointer}>{line}</p>
    ),
  );
  if (!tables.length)
    return (
      <div>
        <h4>Văn bản trích xuất · Trang {page}</h4>
        {paragraphs}
      </div>
    );
  const caption = text
    .flatMap(({ line }) => line.split("\n"))
    .filter((line) =>
      /^(đơn vị|năm \d{4}|cho năm tài chính)/i.test(line.trim()),
    );
  const selected = source.cells[picked];
  return (
    <div className="page-ocr">
      <p className="muted">Bảng trích xuất · Trang {page}</p>
      {caption.length > 0 && <p>{Array.from(new Set(caption)).join(" · ")}</p>}
      {tables.map((table) => (
        <section key={table.index}>
          {table.title && <h4>{table.title}</h4>}
          <div className="financial-table-scroll">
            <table className="financial-table">
              {table.columns.some(Boolean) && (
                <thead>
                  <tr>
                    {table.columns.map((c, i) => {
                      const info = new Set(
                        table.rows
                          .map(
                            (_, r) =>
                              source.cells[
                                `/blocks/${table.index}/table/rows/${r}/${i}`
                              ],
                          )
                          .filter(Boolean)
                          .map((cell) =>
                            [
                              cell.period,
                              cell.value.unit,
                              cell.scale && cell.scale !== "1"
                                ? "× " + cell.scale
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · "),
                          ),
                      );
                      return (
                        <th key={i} scope="col">
                          {c}
                          {info.size === 1 && (
                            <small className="period-unit">
                              {[...info][0]}
                            </small>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
              )}
              <tbody>
                {table.rows.map((row, r) => (
                  <tr
                    key={r}
                    data-selected={picked.startsWith(
                      `/blocks/${table.index}/table/rows/${r}/`,
                    )}
                  >
                    {row.map((value, c) => {
                      const pointer = `/blocks/${table.index}/table/rows/${r}/${c}`;
                      return (
                        <td key={c}>
                          {value && (
                            <button
                              className="row-select"
                              aria-pressed={picked === pointer}
                              onClick={() => open(pointer)}
                            >
                              {value}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {picked && (
        <p role="status">
          Nguồn · PDF trang {page}
          {selected &&
            [
              selected.value.normalized_value,
              selected.value.unit,
              selected.period,
              selected.scale && selected.scale !== "1"
                ? "× " + selected.scale
                : null,
            ]
              .filter(Boolean)
              .map((v) => " · " + v)}
        </p>
      )}
      {text.length > 0 && (
        <details>
          <summary>Văn bản trích xuất trên trang</summary>
          {paragraphs}
        </details>
      )}
    </div>
  );
}

export function FinancialEvidence({
  documentId,
  attemptId,
  page,
  onOpenPage,
  metadataRevision,
  selection,
  onSelect,
}: {
  documentId: string;
  attemptId: string;
  page: number;
  onOpenPage: (location?: PdfLocation) => void;
  metadataRevision: number;
  selection: EvidenceSelection | null;
  onSelect: (selection: EvidenceSelection) => void;
}) {
  const [data, setData] = useState<EvidencePage | null>(null);
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const path = `/documents/${encodeURIComponent(documentId)}/evidence?attempt_id=${encodeURIComponent(attemptId)}&page=${page}&limit=100&offset=`;
    async function load() {
      setLoading(true);
      setError("");
      try {
        let next = await api<EvidencePage>(path + offset);
        const validate = (value: EvidencePage) => {
          if (
            value.pdf_page !== page ||
            value.document_id !== documentId ||
            value.attempt_id !== attemptId
          )
            throw new Error(
              "Dữ liệu không thuộc phiên đang xem. Hãy tải lại dữ liệu.",
            );
        };
        validate(next);
        if (cancelled) return;
        if (
          offset > 0 &&
          data &&
          (next.snapshot_revision !== data.snapshot_revision ||
            next.metadata_revision !== data.metadata_revision)
        ) {
          // Read the first slice of the new snapshot instead of mixing revisions.
          next = await api<EvidencePage>(path + 0);
          validate(next);
          if (cancelled) return;
          setData(next);
        } else {
          setData((previous) =>
            offset === 0
              ? next
              : { ...next, items: [...(previous?.items ?? []), ...next.items] },
          );
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Không tải được evidence.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // data is the already loaded slice; a new slice is requested only by user action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, attemptId, page, offset, refresh]);
  const grouped = groupEvidence(data?.items ?? []);
  return (
    <div>
      {data && data.total > 0 && (
        <div className="evidence-summary">
          <p className="muted">
            {data.items.length}/{data.total} observations · Giá trị gốc
          </p>
          <details>
            <summary>Phiên dữ liệu</summary>
            <p>
              Metadata revision {data.metadata_revision} · Snapshot revision{" "}
              {data.snapshot_revision}
            </p>
            <p>
              Quality không chứng minh độ chính xác tài chính; không tự quy đổi
              đơn vị.
            </p>
          </details>
        </div>
      )}
      {data && data.metadata_revision !== metadataRevision && (
        <p role="status" className="notice">
          Metadata phiên cũ — dữ liệu không thuộc metadata hiện hành.
        </p>
      )}
      {data &&
        selection?.attemptId === attemptId &&
        selection.snapshotRevision !== data.snapshot_revision && (
          <p role="status" className="notice">
            Chi tiết đang chọn thuộc snapshot {selection.snapshotRevision}. Chọn
            lại ô để xem nguồn của snapshot {data.snapshot_revision}.
          </p>
        )}
      {data && data.invalid_pages.length > 0 && (
        <p role="status" className="notice">
          Kết quả một phần: trang chưa hợp lệ{" "}
          {data.invalid_pages.map((p) => p.pdf_page).join(", ")}. Các số liệu đã
          lưu vẫn được hiển thị.
        </p>
      )}
      {error && (
        <p role="alert" className="notice error-message">
          {error}
        </p>
      )}
      {loading && <p role="status">Đang tải evidence…</p>}
      {data && data.total > 0 && (
        <FinancialTable
          {...grouped}
          selectedCellId={
            selection?.attemptId === attemptId
              ? selection.item.evidence_id
              : null
          }
          onSelect={({ rowKey, cellId }) => {
            const item = data?.items.find(
              (i) => i.evidence_id === (cellId ?? rowKey),
            );
            if (item && data)
              onSelect({
                item,
                attemptId,
                metadataRevision: data.metadata_revision,
                snapshotRevision: data.snapshot_revision,
              });
          }}
        />
      )}
      {data && data.total > 0 && data.source_page && (
        <details>
          <summary>Xem bảng và văn bản trích xuất của trang {page}</summary>
          <PageSource
            source={data.source_page}
            page={page}
            onOpenPage={onOpenPage}
          />
        </details>
      )}
      {data &&
        !data.total &&
        (data.source_page?.blocks.length ? (
          <PageSource
            source={data.source_page}
            page={page}
            onOpenPage={onOpenPage}
          />
        ) : (
          <p className="notice">
            Trang {page} chưa có bảng hoặc văn bản trích xuất trong phiên này.
            Có thể xem trang PDF gốc ở khung bên trái.
          </p>
        ))}
      <div className="evidence-actions">
        {data && data.items.length < data.total && (
          <button
            className="button"
            disabled={loading}
            onClick={() => {
              const nextOffset = data.items.length;
              if (nextOffset === offset) setRefresh((r) => r + 1);
              else setOffset(nextOffset);
            }}
          >
            Tải thêm số liệu
          </button>
        )}
        <button
          className="button"
          disabled={loading}
          onClick={() => {
            setOffset(0);
            setRefresh((r) => r + 1);
          }}
        >
          Tải lại số liệu
        </button>
      </div>
    </div>
  );
}
