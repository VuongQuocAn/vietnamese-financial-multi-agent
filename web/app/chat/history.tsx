import { publicText } from "@/lib/reading";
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
  House,
} from "lucide-react";
import { Brand, ThemeButton } from "@/components/navigation";
import type { ChatState } from "./use-chat";
import { graphLink, type Session } from "@/lib/api";

function group(s: Session) {
  if (!s.created) return "Khác";
  const d = new Date(s.created * 1000);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (d >= today) return "Hôm nay";
  today.setDate(today.getDate() - 7);
  if (d >= today) return "7 ngày trước";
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
  const [filter, search] = useState("");
  const rows = sessions.filter((s) =>
    publicText(s.title, "Hội thoại về báo cáo")
      .toLocaleLowerCase("vi")
      .includes(filter.toLocaleLowerCase("vi").trim()),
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
        <Link href={session ? "/documents?session=" + session : "/documents"}>
          <FolderOpen size={18} />
          Thư viện tài liệu
        </Link>
        <Link
          prefetch={false}
          href={
            current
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
        {rows.map((s, i) => (
          <div key={s.id}>
            {(!i || group(rows[i - 1]) !== group(s)) && <h3>{group(s)}</h3>}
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
              <MessageCircle size={15} />
              <span>{publicText(s.title, "Hội thoại về báo cáo")}</span>
            </button>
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
    </aside>
  );
}
