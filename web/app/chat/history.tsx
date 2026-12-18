import { AccountButton, useAccount } from "@/components/account";
import { ManageItem } from "@/components/manage-item";
import { publicText } from "@/lib/reading";
import { processing, type ChatSession } from "./background-jobs";
import { useState } from "react";
import Link from "next/link";
import {
  FolderOpen,
  Network,
  PanelLeftClose,
  Search,
  SquarePen,
  X,
  MessageCircle,
  ScanLine,
  CircleAlert,
  CheckCircle2,
  House,
} from "lucide-react";
import { Brand, ThemeButton } from "@/components/navigation";
import type { ChatState } from "./use-chat";
import { deletedSource, graphLink } from "@/lib/api";

function Status({ session }: { session: ChatSession }) {
  const reports = session.reports ?? [];
  const job = reports.find(processing);
  if (job) {
    const tally =
      job.page_count && job.completed_pages != null
        ? " " + job.completed_pages + "/" + job.page_count + " trang"
        : "";
    return (
      <ScanLine
        role="img"
        aria-label={"Đang xử lý PDF" + tally}
        className="pdf-working"
        size={17}
      />
    );
  }
  if (reports.some((r) => (r.stage && !r.qa_ready) || r.coverage?.partial))
    return (
      <CircleAlert
        role="img"
        aria-label="Báo cáo cần kiểm tra"
        className="pdf-attention"
        size={17}
      />
    );
  if (reports.some((r) => r.qa_ready))
    return (
      <CheckCircle2
        role="img"
        aria-label="Báo cáo sẵn sàng"
        className="pdf-finished"
        size={16}
      />
    );
  return <MessageCircle size={15} />;
}
function group(s: ChatSession) {
  if (s.scope === "public") return "Hội thoại mẫu";
  const stamp = s.updated ?? s.created;
  if (!stamp) return "Khác";
  const d = new Date(stamp * 1000);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (d >= today) return "Hôm nay";
  today.setDate(today.getDate() - 1);
  if (d >= today) return "Hôm qua";
  today.setDate(today.getDate() - 6);
  if (d >= today) return "7 ngày trước";
  if (s.scope === "personal") return "Cũ hơn";
  return "Tháng " + (d.getMonth() + 1) + "/" + d.getFullYear();
}
export function History({
  chat,
  close,
  mobile,
}: {
  chat: ChatState;
  close: () => void;
  mobile: boolean;
}) {
  const {
    sessions,
    session,
    sending,
    loading,
    newSession,
    pickSession,
    setError,
    current,
  } = chat;
  const { mode, publicOnly } = useAccount();
  const [filter, search] = useState("");
  const rows = sessions.filter((s) =>
    publicText(s.title, "Hội thoại về báo cáo")
      .toLocaleLowerCase("vi")
      .includes(filter.toLocaleLowerCase("vi").trim()),
  );
  if (mode === "user")
    rows.sort(
      (a, b) =>
        Number(a.scope === "public") - Number(b.scope === "public") ||
        (b.updated ?? b.created ?? 0) - (a.updated ?? a.created ?? 0),
    );
  const query = new URLSearchParams({ scope: "report" });
  if (session) query.set("session", session);

  return (
    <aside className="session-panel">
      <header>
        <Brand />
        <button
          className="icon-button"
          aria-label={mobile ? "Đóng lịch sử" : "Thu gọn thanh bên"}
          onClick={close}
        >
          {mobile ? <X size={19} /> : <PanelLeftClose size={18} />}
        </button>
      </header>
      <button
        className="primary new-session"
        disabled={sending || loading}
        onClick={() => {
          search("");
          if (mobile) close();
          void newSession();
        }}
      >
        <SquarePen size={17} />
        Cuộc trò chuyện mới
      </button>
      <nav className="chat-nav" aria-label="Công cụ">
        <Link
          href={
            session && !chat.readOnly
              ? "/documents?session=" + session
              : publicOnly
                ? "/documents?guest=1"
                : "/documents"
          }
        >
          <FolderOpen size={18} />
          Thư viện tài liệu
        </Link>
        <Link
          prefetch={false}
          href={
            current && !deletedSource(current, 1)
              ? graphLink(session, current) + "&scope=report"
              : "/graph?" + query
          }
        >
          <Network size={18} />
          Đồ thị EF-EG
        </Link>
      </nav>
      <label className="history-search">
        <Search size={16} />
        <input
          type="search"
          value={filter}
          placeholder="Tìm hội thoại"
          aria-label="Tìm hội thoại"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <nav className="history" aria-label="Lịch sử hội thoại">
        {mode === "user" &&
          !loading &&
          !filter &&
          !sessions.some((s) => s.scope === "personal") && (
            <p>Hội thoại của bạn sẽ được lưu tự động tại đây.</p>
          )}
        {rows.map((s, i) => (
          <div key={s.id}>
            {(!i || group(rows[i - 1]) !== group(s)) && <h3>{group(s)}</h3>}
            <div className="history-line">
              <button
                title={publicText(s.title, "Hội thoại về báo cáo")}
                className="session-item"
                disabled={sending || loading}
                aria-current={s.id === session ? "page" : undefined}
                onClick={() => {
                  if (mobile) close();
                  if (s.id !== session)
                    pickSession(s.id).catch((e) => setError(e.message));
                }}
              >
                <Status session={s} />
                <span>
                  {publicText(s.title, "Hội thoại về báo cáo")}
                  {s.scope === "personal" && (s.updated || s.created) && (
                    <time
                      dateTime={new Date(
                        (s.updated || s.created!) * 1000,
                      ).toISOString()}
                    >
                      {new Date(
                        (s.updated || s.created!) * 1000,
                      ).toLocaleString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: "2-digit",
                        month: "2-digit",
                      })}
                    </time>
                  )}
                </span>
              </button>
              {mode === "user" && s.scope === "personal" && (
                <ManageItem
                  name={publicText(s.title, "Hội thoại về báo cáo")}
                  kind="hội thoại"
                  disabled={sending || loading}
                  change={(title) => chat.changeSession(s.id, title)}
                />
              )}
            </div>
          </div>
        ))}
        {!loading && !rows.length && (
          <p className="muted">
            {filter ? "Không có kết quả." : "Chưa có hội thoại đã lưu."}
          </p>
        )}
      </nav>
      <footer>
        <Link href="/">
          <House size={17} />
          Trang chủ
        </Link>
        <ThemeButton />
      </footer>
      <AccountButton sidebar onOpen={mobile ? close : undefined} />
    </aside>
  );
}
