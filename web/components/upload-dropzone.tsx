"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount } from "./account";
import { FileUp, Plus, X } from "lucide-react";

function ReportStack() {
  return (
    <svg
      className="report-stack"
      viewBox="0 0 96 80"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <rect
          x="28"
          y="7"
          width="45"
          height="59"
          rx="5"
          transform="rotate(14 28 7)"
          fill="currentColor"
          fillOpacity=".14"
        />
        <g transform="rotate(-8 48 40)">
          <path
            d="M29 9H58L71 22V66Q71 71 66 71H29Q24 71 24 66V14Q24 9 29 9Z"
            fill="var(--surface)"
          />
          <path
            d="M58 9V22H71M33 23H48M33 29H43M33 60H61"
            strokeLinecap="round"
          />
          <path
            d="M34 54V46H39V54M45 54V41H50V54M56 54V35H61V54"
            fill="currentColor"
            fillOpacity=".32"
          />
        </g>
      </g>
      <path
        d="M79 7V17M74 12H84M9 44H15M12 41V47"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function UploadDropzone() {
  const { mode, access, usage, allowAction, openAccess, refreshAccount } =
    useAccount();
  const full = access?.ocr && usage && usage.documents >= usage.document_limit;
  const remaining = usage ? Math.max(0, usage.ocr_limit - usage.ocr_used) : 0;
  const paused = access?.ocr && (!access.ocr_enabled || !remaining);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => request.current?.abort(), []);

  function select(files: File[]) {
    if (!allowAction("upload")) return;
    if (request.current || !files.length) return;
    setProgress(null);
    if (files.length !== 1 || !/\.pdf$/i.test(files[0].name)) {
      setFile(null);
      setError("Vui lòng chọn đúng một tệp PDF.");
      return;
    }
    if (access && files[0].size > access.pdf_mb * 1048576) {
      setFile(null);
      setError(`Mỗi PDF được phép tối đa ${access.pdf_mb} MiB.`);
      return;
    }
    setError("");
    setFile(files[0]);
  }

  function upload() {
    if (!file || request.current || !allowAction("upload")) return;
    setUploading(true);
    setProgress(null);
    setError("");
    const data = new FormData();
    data.append("file", file);
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        setProgress(Math.floor((event.loaded / event.total) * 100));
    };
    function fail(message: string) {
      request.current = null;
      setUploading(false);
      setError(message);
    }
    xhr.onerror = () => fail("Mất kết nối khi tải báo cáo. Vui lòng thử lại.");
    xhr.onload = () => {
      if (xhr.status === 401)
        window.dispatchEvent(new Event("ft:unauthorized"));
      if (xhr.status === 403 && mode === "user") openAccess();
      if (xhr.status < 200 || xhr.status >= 300 || !xhr.response?.id) {
        fail(
          xhr.response?.error?.message ??
            (typeof xhr.response?.detail === "string"
              ? xhr.response.detail
              : undefined) ??
            "Tải tệp thất bại. Vui lòng thử lại.",
        );
        return;
      }
      request.current = null;
      setUploading(false);
      setFile(null);
      if (mode === "user") void refreshAccount();
      const session = new URLSearchParams(location.search).get("session");
      router.push(
        `/documents/${xhr.response.id}${session ? "?session=" + encodeURIComponent(session) : ""}`,
      );
    };
    xhr.send(data);
  }

  return (
    <section
      className={`upload-zone${dragging ? " dragging" : ""}`}
      aria-labelledby="upload-title"
      onDragOver={(event) => {
        event.preventDefault();
        if (!request.current) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        select(Array.from(event.dataTransfer.files));
      }}
    >
      <ReportStack />
      <div className="upload-description">
        <h2 id="upload-title">
          {dragging
            ? "Thả tệp PDF tại đây"
            : mode === "guest"
              ? "Lưu báo cáo riêng của bạn"
              : full
                ? "Đã đạt giới hạn lưu PDF"
                : file
                  ? "Báo cáo đã chọn"
                  : "Thêm báo cáo tài chính"}
        </h2>
        <p id="upload-note" role="status">
          {mode === "guest" ? (
            "Đăng nhập để xin quyền tải PDF và đặt câu hỏi. Bạn vẫn có thể xem tài liệu công khai bên dưới."
          ) : mode === "user" && !access?.ocr ? (
            "Cần quyền PDF và OCR để thêm tài liệu. Bấm “Chọn tệp PDF” để xem quyền truy cập."
          ) : full ? (
            "Xóa bớt tài liệu cá nhân để thêm PDF mới. Bạn vẫn có thể mở tài liệu đã lưu."
          ) : paused ? (
            remaining
              ? "Tải lên và OCR đang tạm dừng. Bạn vẫn có thể xem tài liệu đã lưu."
              : "Đã hết hạn mức trang OCR tháng này. Mở mức sử dụng để xem ngày cấp lại."
          ) : file ? (
            <>
              {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MiB
              <br />
              {mode === "user"
                ? "FinTrace gửi trang cần OCR đến OpenAI. Trang có bản lưu hợp lệ được dùng lại."
                : "Trang cần OCR sẽ được gửi tới OpenAI và có thể phát sinh phí."}
            </>
          ) : access ? (
            `Kéo thả PDF tối đa ${access.pdf_mb} MiB. Các trang cần OCR sẽ được gửi tới OpenAI.`
          ) : (
            "Kéo thả một tệp PDF vào đây. FinTrace tự đọc từng trang và chuẩn bị dữ liệu hỏi đáp."
          )}
        </p>
        {mode === "user" && access?.ocr && usage && (
          <p className="muted">
            OCR {access.ocr_enabled ? "đã bật" : "tạm dừng"} · Còn {remaining}/{usage.ocr_limit} trang tháng này
            {" · "}{usage.documents}/{usage.document_limit} PDF đã lưu
            {file && !paused && !!access.ocr_max_usd_per_request && (
              <>
                <br />
                Mỗi lần gọi OCR giữ trước tối đa {access.ocr_max_usd_per_request.toLocaleString("vi-VN")} USD.
                Tổng phí tùy số trang cần OCR và số lần thử.
              </>
            )}
          </p>
        )}
        {uploading && (
          <div className="upload-progress" role="status">
            <progress
              aria-label="Tiến độ gửi PDF"
              value={progress ?? undefined}
              max={100}
            />
            {progress === null
              ? "Đang gửi PDF…"
              : progress === 100
                ? "Đã gửi tệp, đang kiểm tra PDF…"
                : `Đã gửi ${progress}%`}
          </div>
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Tệp PDF"
        hidden
        onChange={(event) => {
          select(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      {file ? (
        <div className="upload-actions">
          <button
            className="button"
            aria-label="Bỏ tệp đã chọn"
            disabled={uploading}
            onClick={() => {
              setFile(null);
              setError("");
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
          <button
            className="button primary"
            onClick={upload}
            disabled={uploading}
          >
            <FileUp size={17} aria-hidden="true" />
            {uploading ? "Đang tải lên…" : "Tải lên và nhận diện"}
          </button>
        </div>
      ) : (
        <button
          className="button primary"
          onClick={() => {
            if (allowAction("upload")) input.current?.click();
          }}
          aria-describedby="upload-note"
        >
          <Plus size={18} aria-hidden="true" />{" "}
          {full || paused ? "Mức sử dụng" : "Chọn tệp PDF"}
        </button>
      )}
    </section>
  );
}
