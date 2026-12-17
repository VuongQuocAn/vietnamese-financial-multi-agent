"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, ChartNoAxesCombined, KeyRound, Send } from "lucide-react";
import { api } from "@/lib/api";
import { useAccount } from "./account";

const labels = {
  user: "Chưa cấp quyền",
  pending: "Đang chờ duyệt",
  approved: "Đã phê duyệt",
  rejected: "Đã từ chối",
  expired: "Đã hết hạn",
  revoked: "Đã thu hồi",
  suspended: "Tạm khóa",
};

export function AccessStatus({ inDialog = false }: { inDialog?: boolean }) {
  const { access, usage, openAccess, openSettings } = useAccount();
  if (!access || !usage) return null;
  const { qa, ocr, status, request_status, expires_at } = access;
  return (
    <div className="access-summary">
      <div aria-live="polite">
        <b>Quyền AI · {labels[status]}</b>
        {request_status && request_status !== status && (
          <p>Yêu cầu gần nhất · {labels[request_status]}</p>
        )}
        {(qa || ocr || status === "expired") && (
          <p>
            {expires_at
              ? "Hạn sử dụng · " +
                new Date(expires_at).toLocaleString("vi-VN", {
                  dateStyle: "short",
                  timeStyle: "short",
                })
              : "Không giới hạn thời gian"}
          </p>
        )}
        <p>
          Hỏi đáp ·{" "}
          {qa
            ? "Còn " +
              Math.max(0, usage.qa_limit - usage.qa_used) +
              " câu hôm nay"
            : "Chưa cấp quyền"}
          {qa && !access.qa_enabled && " · Tạm dừng"}
        </p>
        <p>
          PDF và OCR ·{" "}
          {ocr
            ? "Còn " +
              Math.max(0, usage.ocr_limit - usage.ocr_used) +
              " trang tháng này"
            : "Chưa cấp quyền"}
          {ocr && !access.ocr_enabled && " · OCR tạm dừng"}
        </p>
        {ocr && <p>Tối đa {access.pdf_mb} MiB mỗi PDF</p>}
      </div>
      <button
        type="button"
        onClick={inDialog ? () => openSettings("usage") : openAccess}
      >
        {inDialog ? "Xem mức sử dụng" : "Quyền truy cập AI"}
        <ArrowRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

type Action = "request" | "redeem";

export function AccessPanel({ problem }: { problem: string }) {
  const { access, refreshAccount } = useAccount();
  const [action, setAction] = useState<Action | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const pending =
    access?.request_status === "pending" || access?.status === "pending";
  const canApply =
    !!access &&
    !access.admin &&
    !["approved", "suspended"].includes(access.status);
  const mayRequest = canApply && !pending;
  const request = action === "request";
  if (action && (!canApply || (request && !mayRequest))) {
    // Discard any open form when another session changes this account's grant.
    setAction(null);
    setError("");
  }
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, [action]);

  function choose(value: Action | null) {
    setAction(value);
    setNotice("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || submitting || !canApply || (request && !mayRequest)) return;
    const key = request ? "message" : "code";
    const value = String(
      new FormData(event.currentTarget).get(key) ?? "",
    ).trim();
    if (!request && !value) {
      setError("Vui lòng nhập mã mời.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api("/access/" + action, {
        method: "POST",
        body: JSON.stringify({ [key]: value }),
        signal: AbortSignal.timeout(15000),
      });
      setAction(null);
      setNotice(
        request
          ? "Đã gửi yêu cầu. Bạn có thể theo dõi kết quả tại đây."
          : "Đã kích hoạt mã mời.",
      );
    } catch (e) {
      const message = (e as Error).message;
      setError(
        !request && message.includes(value)
          ? "Chưa thể kích hoạt. Kiểm tra mã rồi thử lại."
          : message,
      );
    } finally {
      await refreshAccount();
      setSubmitting(false);
    }
  }

  return (
    <div className="access-panel">
      <ChartNoAxesCombined
        className="access-mark"
        size={42}
        aria-hidden="true"
      />
      <h2 tabIndex={-1} id="account-title">
        Trải nghiệm AI trực tiếp
      </h2>
      <p className="account-note">
        {mayRequest
          ? "FinTrace là dự án nghiên cứu. Bạn có thể xin quyền hỏi đáp và xử lý PDF hoặc khám phá các hội thoại mẫu."
          : pending && canApply
            ? "Bạn có thể nhập mã mời hoặc khám phá các hội thoại mẫu trong khi chờ duyệt."
            : "Quyền hỏi đáp và xử lý PDF được cấp riêng. Liên hệ quản trị viên nếu cần điều chỉnh."}{" "}
        Bạn vẫn có thể xem tài liệu và lịch sử đã lưu.
      </p>
      <AccessStatus inDialog />
      {notice && <p role="status">{notice}</p>}
      {problem && (
        <p role="alert">
          {problem}{" "}
          <button type="button" onClick={refreshAccount}>
            Thử lại
          </button>
        </p>
      )}
      {canApply && error && <p role="alert">{error}</p>}
      {canApply &&
        (action ? (
          <form ref={form} method="post" onSubmit={submit} autoComplete="off">
            {request ? (
              <label>
                Lời nhắn (không bắt buộc)
                <textarea
                  name="message"
                  rows={3}
                  maxLength={400}
                  placeholder="Bạn muốn dùng FinTrace để làm gì?"
                />
              </label>
            ) : (
              <label>
                Mã mời
                <input
                  name="code"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={256}
                  autoCapitalize="none"
                  placeholder="Dán mã mời của bạn"
                />
              </label>
            )}
            <div className="access-actions">
              <button className="primary" type="submit" disabled={submitting}>
                {submitting
                  ? "Đang gửi…"
                  : request
                    ? "Gửi yêu cầu"
                    : "Kích hoạt"}
              </button>
              <button
                className="button"
                type="button"
                disabled={submitting}
                onClick={() => choose(null)}
              >
                Quay lại
              </button>
            </div>
          </form>
        ) : (
          <div className="access-actions">
            {mayRequest && (
              <button
                className="primary"
                type="button"
                disabled={submitting}
                onClick={() => choose("request")}
              >
                <Send size={17} aria-hidden="true" /> Yêu cầu truy cập
              </button>
            )}
            <button
              className="button"
              type="button"
              disabled={submitting}
              onClick={() => choose("redeem")}
            >
              <KeyRound size={17} aria-hidden="true" /> Nhập mã mời
            </button>
          </div>
        ))}
      <a className="account-guest" href="/chat?demo=1">
        Khám phá demo <ArrowRight size={16} aria-hidden="true" />
      </a>
    </div>
  );
}
