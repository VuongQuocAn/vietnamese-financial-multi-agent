"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Files,
  Gauge,
  KeyRound,
  ShieldCheck,
  HardDrive,
  LogOut,
  MessagesSquare,
  Monitor,
  Moon,
  Palette,
  Settings,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import {
  Avatar,
  useAccount,
  type Tab,
  type Panel,
  type Preferences,
  type Profile,
  type Usage,
} from "./account";
import { AccessPanel, AccessStatus } from "./access-panel";

type Props = {
  panel: Panel;
  close: () => void;
  logout: () => void;
  notice: string;
  problem: string;
  prefs: Partial<Preferences>;
  save: (
    changes: Partial<Pick<Profile, "display_name" | "preferences">>,
  ) => Promise<boolean>;
  saving: boolean;
};
const tabs = [
  ["account", "Tài khoản", UserRound],
  ["display", "Giao diện", Palette],
  ["data", "Dữ liệu", HardDrive],
  ["usage", "Mức sử dụng", Gauge],
] as const;

function Login({ notice, close }: Pick<Props, "notice" | "close">) {
  const [message, setMessage] = useState(notice);
  const [pending, setPending] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function signIn() {
    setPending(true);
    setMessage("");
    const controller = new AbortController();
    abort.current = controller;
    const data = new FormData();
    data.set("next", location.pathname === "/" ? "/chat" : location.pathname + location.search);
    try {
      const res = await fetch("/auth/login", {
        method: "POST",
        body: data,
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(12000),
        ]),
      });
      if (!res.ok) {
        setMessage(
          res.status === 403
            ? "Mở FinTrace tại địa chỉ được cấu hình cho đăng nhập."
            : "Chưa kết nối được với dịch vụ đăng nhập. Vui lòng thử lại.",
        );
        setPending(false);
        return;
      }
      const { url } = await res.json();
      if (!controller.signal.aborted) location.assign(url);
    } catch {
      setMessage("Mất kết nối. Kiểm tra mạng rồi thử lại.");
      setPending(false);
    }
  }
  return (
    <div className="account-login">
      <svg
        className="account-trace"
        aria-hidden="true"
        viewBox="0 0 340 124"
        fill="none"
      >
        <g stroke="currentColor" strokeWidth="1.6">
          <path
            opacity=".22"
            d="M1 65H53L88 32H140M28 106H76L114 74H140M197 58H237L273 30H320M193 84H247L272 106H338M215 58L263 77H300"
          />
          <path
            className="account-flow"
            d="M1 65H53L88 32H140M28 106H76L114 74H140M197 58H237L273 30H320M193 84H247L272 106H338"
          />
        </g>
        <g fill="currentColor">
          <circle cx="53" cy="65" r="3" />
          <circle cx="88" cy="32" r="6" />
          <circle cx="273" cy="30" r="4" />
          <circle cx="247" cy="84" r="5" />
        </g>
        <g fill="#009e9d">
          <circle cx="76" cy="106" r="5" />
          <circle cx="300" cy="77" r="4" />
          <circle cx="237" cy="58" r="4" />
        </g>
        <rect
          x="134"
          y="15"
          width="72"
          height="92"
          rx="13"
          fill="var(--surface)"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          d="M150 35H175M150 47H187M151 86V75M163 86V64M175 86V70M187 86V58"
        />
        <circle
          cx="203"
          cy="91"
          r="15"
          fill="#087561"
          stroke="var(--surface)"
          strokeWidth="3"
        />
        <path
          stroke="white"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M197 91l4 4 8-9"
        />
      </svg>
      <h2 tabIndex={-1} id="account-title">
        Đăng nhập FinTrace
      </h2>
      <p>Lưu báo cáo riêng và tiếp tục hội thoại trên mọi thiết bị.</p>
      {message && <p role="alert">{message}</p>}
      <button
        type="button"
        className="account-google"
        disabled={pending}
        onClick={signIn}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <path
            fill="#4285F4"
            d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.3h6a5 5 0 0 1-2.2 3.3v2.8h3.6c2.1-1.9 3.2-4.7 3.2-8.1Z"
          />
          <path
            fill="#34A853"
            d="M12 23c3 0 5.5-1 7.4-2.6l-3.6-2.8a6.6 6.6 0 0 1-10-3.5H2.1V17A11 11 0 0 0 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.4a6 6 0 0 1 4.3 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9A6.6 6.6 0 0 1 12 5.4Z"
          />
        </svg>
        {pending ? "Đang mở Google…" : "Tiếp tục với Google"}
      </button>
      <button type="button" className="account-guest" onClick={close}>
        Tiếp tục với tư cách khách
      </button>
      <small>Khách có thể xem báo cáo và hội thoại công khai.</small>
    </div>
  );
}

function quotaReset(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.valueOf())
    ? "Chưa có lịch đặt lại"
    : "Đặt lại lúc " +
        date.toLocaleString("vi-VN", {
          dateStyle: "short",
          timeStyle: "short",
        });
}

function Limits({ usage }: { usage: Usage }) {
  const { access } = useAccount();
  const items = [
    ["Câu hỏi", usage.qa_used, usage.qa_limit, quotaReset(usage.qa_reset_at)],
    [
      "Trang OCR",
      usage.ocr_used,
      usage.ocr_limit,
      quotaReset(usage.ocr_reset_at),
    ],
    [
      "Tài liệu đã tải lên",
      usage.documents,
      usage.document_limit,
      "Xóa tài liệu để giải phóng chỗ trống.",
    ],
  ] as const;
  return (
    <>
      <AccessStatus />
      {access?.jobs_enabled === false && (
        <p role="status">FinTrace đang ở chế độ xem. Bạn vẫn có thể đọc tài liệu và lịch sử đã lưu.</p>
      )}
      {items.map(([label, used, limit, caption], i) => (
        <div className="account-meter" key={label}>
          <div>
            <b>{label}</b>
            <span>
              {limit > 0
                ? "Còn " + Math.max(0, limit - used) + " / " + limit
                : i === 2 && used
                  ? "Đã lưu " + used
                  : "Chưa có hạn mức"}
            </span>
          </div>
          {limit > 0 && (
            <>
              <progress
                aria-label={label + " đã dùng"}
                value={Math.min(used, limit)}
                max={limit}
              />
              <small>
                {used >= limit && (
                  <strong>
                    {i === 2 ? "Thư viện đã đầy. " : "Đã hết hạn mức. "}
                  </strong>
                )}
                {caption}
              </small>
            </>
          )}
        </div>
      ))}
    </>
  );
}

function SettingsPanel({
  tab,
  prefs,
  save,
  saving,
  logout,
  close,
}: Pick<Props, "prefs" | "save" | "saving" | "logout" | "close"> & {
  tab: Tab;
}) {
  const { user, name, usage } = useAccount();
  const [input, setInput] = useState(name);
  const [saved, setSaved] = useState(false);
  async function persist(data: Parameters<Props["save"]>[0]) {
    setSaved(false);
    setSaved(await save(data));
  }
  if (tab === "data")
    return (
      <>
        <div className="account-storage">
          <HardDrive size={24} />
          <div>
            <b>Dung lượng tài liệu</b>
            <p>
              {usage
                ? (usage.storage_bytes / 1048576).toLocaleString("vi-VN", {
                    maximumFractionDigits: 2,
                  }) + " MB"
                : "Chưa có thông tin"}
            </p>
          </div>
        </div>
        {/* A full navigation applies the filter even when already on that page. */}
        {(
          [
            ["/chat?history=1", "Lịch sử hội thoại", MessagesSquare],
            ["/documents?library=personal", "Tài liệu cá nhân", Files],
          ] as const
        ).map(([path, label, Icon]) => (
          <a className="account-row" key={path} href={path} onClick={close}>
            <Icon size={19} />
            {label}
            <ArrowUpRight size={17} />
          </a>
        ))}
        <p className="account-note">
          Mở danh sách để đổi tên hoặc xóa từng mục.
        </p>
      </>
    );
  if (tab === "usage")
    return usage ? <Limits usage={usage} /> : <p>Chưa có thông tin hạn mức.</p>;
  return (
    <>
      {tab === "account" ? (
        <>
          <div className="account-person">
            <Avatar size={52} />
            <div>
              <b>{user?.email || "Chưa có email"}</b>
              <small>
                {user?.provider === "google"
                  ? "Đăng nhập bằng Google"
                  : "Đăng nhập bằng email"}
              </small>
            </div>
          </div>
          <AccessStatus />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim()) void persist({ display_name: input.trim() });
            }}
          >
            <label>
              Tên hiển thị
              <input
                type="text"
                value={input}
                required
                maxLength={120}
                autoComplete="nickname"
                onChange={(e) => {
                  setInput(e.target.value);
                  setSaved(false);
                }}
              />
            </label>
            <button
              type="submit"
              className="primary"
              disabled={saving || !input.trim() || input.trim() === name}
            >
              Lưu thay đổi
            </button>
          </form>
          <button
            type="button"
            className="account-row account-exit"
            onClick={logout}
          >
            <LogOut size={18} /> Đăng xuất
          </button>
        </>
      ) : (
        <>
          <fieldset disabled={saving}>
            <legend>Chủ đề</legend>
            <div className="account-themes">
              {(
                [
                  ["light", "Sáng", Sun],
                  ["dark", "Tối", Moon],
                  ["system", "Hệ thống", Monitor],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={(prefs.theme || "system") === value}
                  onClick={() => persist({ preferences: { theme: value } })}
                >
                  <Icon size={20} />
                  {label}
                </button>
              ))}
            </div>
            <label className="account-switch">
              <input
                type="checkbox"
                checked={!!prefs.reduced_motion}
                onChange={(e) =>
                  persist({ preferences: { reduced_motion: e.target.checked } })
                }
              />
              Giảm chuyển động
            </label>
            <label>
              Mức độ chi tiết câu trả lời
              <select
                value={prefs.detail || "standard"}
                onChange={(e) =>
                  persist({
                    preferences: {
                      detail: e.target.value as Preferences["detail"],
                    },
                  })
                }
              >
                <option value="short">Ngắn gọn</option>
                <option value="standard">Tiêu chuẩn</option>
                <option value="detail">Chi tiết</option>
              </select>
            </label>
          </fieldset>
        </>
      )}
      <div role="status">
        {saving ? (
          "Đang lưu…"
        ) : saved ? (
          <>
            <Check size={15} /> Đã lưu
          </>
        ) : null}
      </div>
    </>
  );
}

export function AccountDialog(props: Props) {
  const { panel, close, problem, logout } = props;
  const { user, name, access, openAccess, openSettings, refreshAccount } =
    useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const menu = panel === "menu",
    login = panel === "login",
    accessPanel = panel === "access";
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (["usage", "data", "access", "menu"].includes(panel))
      void refreshAccount();
  }, [panel, refreshAccount]);
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [menu, login, accessPanel]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-title"
      className={
        "account-dialog " +
        (menu
          ? "is-menu"
          : login
            ? "is-login"
            : accessPanel
              ? "is-access"
              : "is-settings")
      }
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="account-inner">
        <button
          type="button"
          className="icon-button account-close"
          onClick={close}
          aria-label="Đóng"
        >
          <X size={20} />
        </button>
        {login ? (
          <Login {...props} />
        ) : panel === "access" ? (
          <AccessPanel problem={problem} />
        ) : menu ? (
          <>
            <div className="account-person">
              <Avatar size={43} />
              <div>
                <h2 tabIndex={-1} id="account-title">
                  {name}
                </h2>
                <small>{user?.email}</small>
              </div>
            </div>
            {access?.admin && (
              <a className="account-row" href="/admin">
                <ShieldCheck size={19} />
                Quản trị FinTrace
                <ArrowUpRight size={16} />
              </a>
            )}
            <button className="account-row" type="button" onClick={openAccess}>
              <KeyRound size={19} />
              Quyền truy cập AI
              <ChevronRight size={16} />
            </button>
            <button
              className="account-row"
              type="button"
              onClick={() => openSettings()}
            >
              <Settings size={19} />
              Cài đặt
              <ChevronRight size={16} />
            </button>
            <button
              className="account-row"
              type="button"
              onClick={() => openSettings("usage")}
            >
              <Gauge size={19} />
              Mức sử dụng
              <ChevronRight size={16} />
            </button>
            <button
              className="account-row account-exit"
              type="button"
              onClick={logout}
            >
              <LogOut size={19} />
              Đăng xuất
            </button>
          </>
        ) : (
          <>
            <h2 tabIndex={-1} id="account-title">
              Cài đặt
            </h2>
            <div className="account-settings">
              <nav aria-label="Nhóm cài đặt">
                {tabs.map(([key, label, Icon]) => (
                  <button
                    type="button"
                    key={key}
                    aria-current={key === panel ? "page" : undefined}
                    onClick={() => openSettings(key)}
                  >
                    <Icon size={18} />
                    {label}
                  </button>
                ))}
              </nav>
              <section>
                {problem && (
                  <p role="alert">
                    {problem}{" "}
                    <button type="button" onClick={refreshAccount}>
                      Thử lại
                    </button>
                  </p>
                )}
                <SettingsPanel {...props} tab={panel} key={panel} />
              </section>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
