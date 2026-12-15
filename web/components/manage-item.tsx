"use client";

import { useId, useRef, useState } from "react";
import { Ellipsis, Pencil, Trash2, X } from "lucide-react";
import "./personal.css";

export function ManageItem({
  name,
  kind,
  disabled,
  change,
}: {
  name: string;
  kind: "tài liệu" | "hội thoại";
  disabled?: boolean;
  change: (title?: string) => Promise<void>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(name);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const document = kind === "tài liệu";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || (!deleting && !draft.trim())) return;
    setSaving(true);
    setError("");
    try {
      await change(deleting ? undefined : draft.trim());
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <button
        className="icon-button manage-item"
        title={"Quản lý " + kind}
        aria-label={"Quản lý " + kind + " " + name}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setDraft(name);
          setError("");
          setDeleting(false);
          dialog.current?.showModal();
        }}
      >
        <Ellipsis size={18} />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={id}
        className="item-dialog"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <form onSubmit={submit}>
          <header>
            <h2 id={id}>
              {(deleting ? "Xóa " : "Quản lý ") + kind + (deleting ? "?" : "")}
            </h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Đóng"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </header>
          {deleting ? (
            <>
              <strong>{name}</strong>
              <p>
                {document
                  ? "PDF và dữ liệu trích xuất sẽ bị xóa vĩnh viễn. Bạn vẫn có thể đọc hội thoại cũ nhưng sẽ không mở được nguồn này."
                  : "Toàn bộ câu hỏi, câu trả lời và đánh giá trong hội thoại này sẽ bị xóa vĩnh viễn. Các tài liệu vẫn được giữ trong thư viện."}
              </p>
            </>
          ) : (
            <label>
              {document ? "Tên hiển thị" : "Tên hội thoại"}
              <input
                name="name"
                value={draft}
                maxLength={120}
                required
                onChange={(e) => setDraft(e.target.value)}
                disabled={saving}
              />
            </label>
          )}
          {error && <div role="alert">{error}</div>}
          <div className="item-buttons">
            {!deleting && (
              <button
                type="button"
                className="remove-item"
                disabled={saving}
                onClick={() => {
                  setDeleting(true);
                  setError("");
                  cancel.current?.focus();
                }}
              >
                <Trash2 size={16} /> Xóa
              </button>
            )}
            <button
              ref={cancel}
              type="button"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="primary"
              data-delete={deleting}
              disabled={
                saving ||
                (!deleting && (!draft.trim() || draft.trim() === name))
              }
            >
              {saving ? (
                "Đang lưu…"
              ) : deleting ? (
                "Xác nhận xóa"
              ) : (
                <>
                  <Pencil size={15} /> Đổi tên
                </>
              )}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
