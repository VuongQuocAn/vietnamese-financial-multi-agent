"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertOctagon,
  Check,
  Inbox,
  MessagesSquare,
  RefreshCw,
  ShieldCheck,
  Ticket,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { useAccount } from "@/components/account";
import { aiMode, modeLabels, type Action, type Data, type DialogState } from "./contract";
import { Budget, Dialog } from "./forms";
import { Overview } from "./overview";
import { Users, Feedback, Requests, Invitations } from "./lists";
import "./admin.css";

const pages = {
  overview: { title: "Tổng quan", icon: Activity, Body: Overview },
  users: { title: "Người dùng", icon: UsersRound, Body: Users },
  requests: { title: "Yêu cầu truy cập", icon: Inbox, Body: Requests },
  invites: { title: "Mã mời", icon: Ticket, Body: Invitations },
  budget: { title: "Ngân sách và cấu hình", icon: WalletCards, Body: Budget },
  feedback: { title: "Phản hồi", icon: MessagesSquare, Body: Feedback },
};

const saved: Record<Action, string> = {
  grant: "Đã cập nhật quyền truy cập.",
  reject: "Đã từ chối yêu cầu.",
  suspend: "Đã tạm khóa quyền AI.",
  revoke: "Đã thu hồi quyền AI.",
  invite: "Đã tạo mã mời.",
  "cancel-invite": "Đã thu hồi mã mời.",
  settings: "Đã lưu cấu hình.",
  stop: "Đã dừng nhận yêu cầu AI mới.",
  feedback: "Đã cập nhật phản hồi.",
};

function subscribe(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}

function section() {
  const id = location.hash.slice(1);
  return Object.hasOwn(pages, id) ? (id as keyof typeof pages) : "overview";
}

async function request<T>(action?: Action, payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/admin" + (action ? "/" + action : ""), {
    cache: "no-store",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
    ...(action
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
      : {}),
  });
  if (response.status === 401 || response.status === 403) {
    location.replace("/chat");
    throw Error("Phiên quản trị không còn hiệu lực.");
  }
  const value = await response.json().catch(() => null);
  if (!response.ok || !value || (action ? !value.ok : !value.settings))
    throw Error(
      typeof value?.detail === "string"
        ? value.detail
        : "Máy chủ chưa xác nhận thao tác. Hãy tải lại dữ liệu.",
    );
  return value;
}

function explain(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError")
    return "Máy chủ chưa phản hồi. Hãy tải lại dữ liệu để kiểm tra kết quả trước khi thử lại.";
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : "Mất kết nối. Hãy tải lại dữ liệu để kiểm tra kết quả.";
}

export default function AdminPage() {
  const { mode, userId, refreshAccount } = useAccount();
  const active = useSyncExternalStore(subscribe, section, () => "overview" as const);
  const [data, setData] = useState<Data>();
  const [dialog, open] = useState<DialogState>();
  const [busy, setBusy] = useState(false);
  const [success, notify] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const ready = !!data;
  const { title, Body } = pages[active];

  useEffect(() => {
    if (mode !== "user") {
      location.replace("/chat");
      return;
    }
    const controller = new AbortController();
    request<Data>(undefined, undefined, controller.signal)
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(explain(err));
      });
    return () => controller.abort();
  }, [mode, userId]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => notify(""), 5000);
    return () => window.clearTimeout(timer);
  }, [success]);

  useEffect(() => {
    if (!ready) return;
    document.title = title + " · Quản trị FinTrace";
    window.scrollTo(0, 0);
  }, [title, ready]);

  async function update(action?: Action, payload?: object) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    notify("");
    let changed = false;
    try {
      if (action) {
        const result = await request<{ code?: string }>(action, payload);
        changed = true;
        open(result.code ? { kind: "code", code: result.code } : undefined);
        notify(saved[action]);
        if (action === "settings" || action === "stop") void refreshAccount();
      }
      setData(await request<Data>());
      return true;
    } catch (err) {
      setError((changed ? "Đã lưu. Dữ liệu đang hiển thị có thể đã cũ. " : "") + explain(err));
      return changed;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!data || mode !== "user")
    return (
      <main className="account-wait">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="primary" disabled={busy} onClick={() => void update()}>
              Thử lại
            </button>
          </>
        ) : (
          <>
            <span className="account-dot" />
            <p role="status">Đang kiểm tra quyền quản trị…</p>
          </>
        )}
      </main>
    );

  const members = new Map(data.users.map((user) => [user.id, user]));
  const controls = {
    data,
    members,
    busy,
    save: update,
    open: (state: DialogState) => {
      setError("");
      open(state);
    },
  };
  const pending = data.requests.filter((item) => item.status === "pending").length;
  const enabled = data.settings.enabled && data.deployment_enabled && data.jobs_enabled && data.key_ready;
  return (
    <div className="ac-shell">
      <a
        href="#ac-content"
        className="ac-skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("ac-content")?.focus();
        }}
      >
        Đến nội dung chính
      </a>
      <aside className="ac-side">
        <strong className="ac-brand">
          <ShieldCheck size={21} aria-hidden />
          Quản trị
        </strong>
        <nav aria-label="Quản trị">
          {Object.entries(pages).map(([id, { title, icon: Icon }]) => (
            <a key={id} href={"#" + id} aria-current={active === id ? "page" : undefined}>
              <Icon size={18} aria-hidden />
              {id === "budget" ? "Ngân sách" : title}
              {id === "requests" && pending > 0 && <span>{pending}</span>}
            </a>
          ))}
        </nav>
        <div className="ac-system">
          {(
            [
              ["AI", enabled],
              ["QA Owner", data.qa_ready],
              ["OCR Owner", data.ocr_ready],
            ] as const
          ).map(([label, on]) => (
            <div key={label}>
              {label}
              <strong className={on ? "ac-good" : "muted"}>{on ? "Bật" : "Tắt"}</strong>
            </div>
          ))}
          <small>
            Chế độ · {modeLabels[aiMode(data.settings)]}
          </small>
        </div>
      </aside>
      <main id="ac-content" tabIndex={-1}>
        <header className="ac-between">
          <h1>{title}</h1>
          <div className="ac-actions">
            <button
              className="icon-button"
              aria-label="Tải lại dữ liệu"
              title="Tải lại dữ liệu"
              disabled={busy}
              onClick={() => void update()}
            >
              <RefreshCw size={18} className={busy ? "ac-spin" : ""} aria-hidden />
            </button>
            <button
              className="ac-btn ac-danger"
              disabled={busy}
              onClick={() => controls.open({ kind: "stop" })}
            >
              <AlertOctagon size={17} aria-hidden />
              Dừng AI khẩn cấp
            </button>
          </div>
        </header>
        {(!data.key_ready || !data.deployment_enabled || !data.jobs_enabled) && (
          <p className="ac-warn" role="status">
            {!data.key_ready && "Máy chủ chưa có khóa API. "}
            {(!data.deployment_enabled || !data.jobs_enabled) && "Máy chủ chưa cho phép xử lý AI. "}
            Bạn vẫn có thể quản lý quyền và ngân sách.
          </p>
        )}
        {success && (
          <div className="ac-success" role="status">
            <Check size={16} aria-hidden />
            {success}
          </div>
        )}
        {error && !dialog && (
          <p className="ac-error" role="alert">
            {error}
          </p>
        )}
        <Body {...controls} />
      </main>
      {dialog && (
        <Dialog
          key={dialog.kind}
          {...controls}
          state={dialog}
          error={error}
          close={() => {
            setError("");
            open(undefined);
          }}
        />
      )}
    </div>
  );
}
