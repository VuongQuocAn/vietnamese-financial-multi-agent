import { useCallback, useRef, useLayoutEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  FileText,
  FolderOpen,
  Paperclip,
  X,
} from "lucide-react";
import Link from "next/link";
import { useAccount } from "@/components/account";
import { ChatModelPicker } from "@/components/chat-model-picker";
import Attachment, { attachmentName } from "@/components/chat-attachment";
import type { ChatState } from "./use-chat";

export function Composer({ chat }: { chat: ChatState }) {
  const {
    scope,
    session,
    removeReport,
    question,
    setQuestion,
    files,
    setFiles,
    model,
    chooseModel,
    sending,
    loading,
    busy,
    send,
    canSend,
    qaNotice,
    fileLimit,
    error,
    setError,
    away,
    jump,
    uploading,
  } = chat;
  const { mode, access, allowAction, openLogin, openAccess, openSettings } =
    useAccount();
  const input = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [dragging, setDragging] = useState(false);
  const [statuses, updateStatuses] = useState<Record<string, string>>({});
  const onStatus = useCallback((id: string, message: string) => {
    updateStatuses((prev) =>
      prev[id] === message ? prev : { ...prev, [id]: message },
    );
  }, []);
  const messages =
    scope?.reports?.map((r) => statuses[r.document]).filter(Boolean) ?? [];
  const summary =
    messages.find((s) => s !== "Sẵn sàng hỏi đáp") ||
    messages[0] ||
    "Xem trạng thái";
  const disabled = sending || loading || busy;
  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    function size() {
      if (!el) return;
      el.style.height = "auto";
      if (el.value) el.style.height = el.scrollHeight + "px";
    }
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, [question]);
  function attach(list: FileList | null) {
    if (!list?.length || disabled || !allowAction("upload")) return;
    const items = Array.from(list);
    if (items.some((f) => !f.name.toLowerCase().endsWith(".pdf"))) {
      setError("Vui lòng chọn tệp PDF.");
      return;
    }
    if (access && items.some((f) => f.size > access.pdf_mb * 1048576)) {
      setError(`Mỗi PDF được phép tối đa ${access.pdf_mb} MiB.`);
      return;
    }
    setFiles((old) => [
      ...old,
      ...items.filter(
        (f) =>
          !old.some(
            (a) =>
              a.name === f.name &&
              a.size === f.size &&
              a.lastModified === f.lastModified,
          ),
      ),
    ]);
  }
  return (
    <div className="composer-area">
      <div className="composer-context">
        {away && (
          <button className="jump-latest" onClick={jump}>
            <ArrowDown size={15} /> Tin mới nhất
          </button>
        )}
        {error && (
          <div role="alert" className="error-banner">
            <p>
              {error.includes("OPENAI_API_KEY")
                ? "Chưa cấu hình dịch vụ AI. Bạn vẫn có thể xem hội thoại đã lưu, tài liệu và đồ thị."
                : error}
            </p>
            <button aria-label="Đóng thông báo" onClick={() => setError("")}>
              <X size={17} />
            </button>
          </div>
        )}
        {!chat.readOnly && mode === "user" && !access?.qa && (
          <button className="limit-notice" onClick={openAccess}>
            {access?.request_status === "pending"
              ? "Đang chờ duyệt · Xem quyền truy cập AI"
              : "Trải nghiệm AI trực tiếp · Xem quyền truy cập"}
          </button>
        )}
        {!chat.readOnly && (qaNotice || fileLimit) && (
          <button
            className="limit-notice"
            onClick={() => openSettings("usage")}
          >
            {qaNotice}{" "}
            {fileLimit
              ? "Đã đạt giới hạn lưu PDF."
              : access?.ocr &&
                "Bạn vẫn có thể đính kèm PDF khi để trống câu hỏi."}{" "}
            Xem mức sử dụng
          </button>
        )}
        {!!scope?.reports?.length && (
          <details key={session} className="attached-reports">
            <summary>
              <FileText size={16} />
              {scope.reports.length} báo cáo đính kèm
              <span role="status">{summary}</span>
            </summary>
            <div>
              {scope.reports.map((r, i) => (
                <Attachment
                  key={r.document}
                  id={r.document}
                  coverage={r.coverage}
                  session={session}
                  onStatus={onStatus}
                  number={i + 1}
                  removeDisabled={disabled}
                  readOnly={chat.readOnly}
                  onRemove={() => removeReport(r.document)}
                />
              ))}
            </div>
          </details>
        )}
      </div>
      {chat.readOnly ? (
        <div className="sample-note">
          <div>
            <strong>
              {scope ? "Hội thoại mẫu" : "Bạn đang ở chế độ khách"}
            </strong>
            <p>
              {mode === "guest"
                ? "Đăng nhập để tạo hội thoại và xin quyền sử dụng AI."
                : "Tạo hội thoại riêng để đặt câu hỏi về các báo cáo công khai."}
            </p>
          </div>
          <button
            className="primary"
            disabled={sending || loading}
            onClick={mode === "guest" ? openLogin : chat.newSession}
          >
            {mode === "guest" ? "Đăng nhập" : "Hội thoại mới"}
          </button>
        </div>
      ) : (
        <form
          onSubmit={send}
          className={"composer" + (dragging ? " dropping" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            attach(e.dataTransfer.files);
          }}
        >
          {dragging && <span className="drop-hint">Thả PDF vào đây</span>}
          <input
            hidden
            ref={input}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            aria-label="Chọn báo cáo PDF"
            onChange={(e) => {
              attach(e.target.files);
              e.target.value = "";
            }}
          />
          {!!files.length && (
            <div className="file-queue">
              {files.map((f, i) => {
                const label = attachmentName(
                  f.name,
                  (scope?.reports?.length ?? 0) + i + 1,
                );
                return (
                  <div key={i} className="pending-file">
                    <FileText size={17} />
                    <span>{label}</span>
                    {uploading ? "Đang tải…" : null}
                    <button
                      type="button"
                      disabled={sending}
                      aria-label={"Bỏ " + label}
                      onClick={() => setFiles(files.filter((_, n) => n !== i))}
                    >
                      <X size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {files.length > 0 && (
            <p className="upload-cost-note">
              {mode === "user" && !access?.ocr_enabled
                ? "Tải lên và OCR đang tạm dừng. Xem lại quyền trong tài khoản."
                : "Trang cần OCR sẽ được gửi tới OpenAI và có thể phát sinh phí."}
            </p>
          )}
          <textarea
            ref={text}
            id="question"
            rows={1}
            aria-label="Câu hỏi"
            placeholder="Hỏi về báo cáo, chỉ tiêu hoặc phép tính…"
            value={question}
            disabled={sending || loading}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.nativeEvent.keyCode !== 229
              ) {
                e.preventDefault();
                if (canSend) e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="composer-tools">
            <button
              type="button"
              className="icon-button"
              aria-label="Đính kèm báo cáo PDF"
              title="Đính kèm PDF"
              disabled={disabled}
              onClick={() => {
                if (allowAction("upload")) input.current?.click();
              }}
            >
              <Paperclip size={19} />
            </button>
            <Link
              className="chat-secondary library-btn"
              aria-label="Chọn từ Tài liệu"
              href={session ? "/documents?session=" + session : "/documents"}
            >
              <FolderOpen size={17} />
              <span>Chọn tài liệu</span>
            </Link>
            <ChatModelPicker
              value={model}
              disabled={disabled}
              onChange={chooseModel}
            />
            <button
              className="send-btn"
              type="submit"
              aria-label={
                files.length && !question.trim()
                  ? "Đính kèm tệp đã chọn"
                  : "Gửi câu hỏi"
              }
              disabled={!canSend}
            >
              <ArrowUp size={21} strokeWidth={2.4} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
