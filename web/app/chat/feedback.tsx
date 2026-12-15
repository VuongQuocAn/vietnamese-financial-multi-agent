import { useEffect, useRef, useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { api, type Feedback, type Run } from "@/lib/api";

const reasons = [
  "Sai số liệu",
  "Sai kỳ báo cáo",
  "Sai doanh nghiệp",
  "Thiếu thông tin",
  "Dẫn nguồn không chính xác",
  "Giải thích khó hiểu",
  "Phản hồi chậm",
  "Vấn đề khác",
];

export function AnswerFeedback({ run }: { run: Run }) {
  const [open, toggle] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (open) form.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const [feedback, save] = useState(run.feedback);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(data: Feedback) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      save(
        await api<Feedback>("/runs/" + run.id + "/feedback", {
          method: "PUT",
          body: JSON.stringify(data),
        }),
      );
      toggle(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="answer-feedback">
      <div className="feedback-votes">
        <button
          className="icon-button"
          aria-label="Hữu ích"
          title="Hữu ích"
          aria-pressed={feedback?.rating === "positive"}
          disabled={saving}
          onClick={() => void submit({ rating: "positive" })}
        >
          <ThumbsUp size={16} />
        </button>
        <button
          className="icon-button"
          aria-label="Chưa hữu ích"
          title="Chưa hữu ích"
          aria-expanded={open}
          aria-pressed={feedback?.rating === "negative"}
          disabled={saving}
          onClick={() => {
            setError("");
            toggle(!open);
          }}
        >
          <ThumbsDown size={16} />
        </button>
        <span role="status">
          {saving ? "Đang lưu…" : feedback && !open ? "Đã lưu đánh giá" : ""}
        </span>
      </div>
      {open && (
        <form
          ref={form}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void submit({
              rating: "negative",
              category: String(data.get("category") || "") || undefined,
              comment: String(data.get("comment") || "").trim() || undefined,
            });
          }}
        >
          <label>
            Bạn muốn cải thiện điều gì?
            <select name="category" defaultValue={feedback?.category || ""}>
              <option value="">Chọn lý do (không bắt buộc)</option>
              {reasons.map((reason) => (
                <option key={reason}>{reason}</option>
              ))}
            </select>
          </label>
          <label>
            Ghi chú (không bắt buộc)
            <textarea
              name="comment"
              rows={2}
              maxLength={1000}
              defaultValue={feedback?.comment || ""}
              placeholder="Tránh ghi thông tin cá nhân hoặc số liệu riêng tư."
            />
          </label>
          <div className="item-buttons">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setError("");
                toggle(false);
              }}
            >
              Hủy
            </button>
            <button className="primary" disabled={saving}>
              Gửi đánh giá
            </button>
          </div>
        </form>
      )}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
