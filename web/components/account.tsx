"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronUp, LogIn, UserRound } from "lucide-react";
import { AccountDialog } from "./account-dialog";

export type Preferences = {
  theme: "light" | "dark" | "system";
  reduced_motion: boolean;
  detail: "short" | "standard" | "detail";
};
export type Tab = "account" | "display" | "data" | "usage";
export type Panel = Tab | "login" | "menu";
export type User = {
  id: string;
  email: string;
  avatar_url: string | null;
  display_name: string;
  provider: string;
};
export type Usage = {
  qa_used: number;
  qa_limit: number;
  ocr_used: number;
  ocr_limit: number;
  documents: number;
  document_limit: number;
  storage_bytes: number;
  qa_reset_at: string;
  ocr_reset_at: string;
  ai_enabled: boolean;
};
export type Profile = {
  display_name: string;
  preferences: Partial<Preferences>;
  usage: Usage;
};
type Changes = Partial<Omit<Profile, "usage">>;
type Account = {
  mode: "local" | "guest" | "user";
  userId: string | null;
  user: User | null;
  name: string;
  usage: Usage | null;
  detail: Preferences["detail"];
  reducedMotion: boolean;
  openLogin: () => void;
  openMenu: () => void;
  openSettings: (tab?: Tab) => void;
  refreshAccount: () => Promise<void>;
  toggleTheme: () => void;
};

const Context = createContext<Account | null>(null);
export function useAccount() {
  const account = useContext(Context);
  if (!account) throw Error("Missing AccountProvider");
  return account;
}

const cloud = process.env.NEXT_PUBLIC_FINTRACE_MODE === "cloud";
const switchKey = "ft-auth-change";
const authMessages: Record<string, string> = {
  "revocation-pending":
    "Đã đăng xuất trên trình duyệt này. Máy chủ chưa xác nhận việc thu hồi phiên.",
  cancelled: "Bạn đã hủy đăng nhập. Bạn vẫn có thể xem tài liệu công khai.",
  failed: "Chưa thể đăng nhập. Vui lòng thử lại trong cùng trình duyệt.",
  offline: "Mất kết nối khi đăng nhập. Kiểm tra mạng rồi thử lại.",
  expired: "Phiên đã hết hạn. Đăng nhập lại để tiếp tục.",
};

function clearPrivateState() {
  for (const key of ["sessionStorage", "localStorage"] as const) {
    try {
      const storage = window[key];
      for (const item of Object.keys(storage))
        if (item.startsWith("ft-account:")) storage.removeItem(item);
    } catch {}
  }
}

function notifyTabs() {
  try {
    localStorage.setItem(switchKey, crypto.randomUUID());
  } catch {}
}

function storedTheme(): Preferences["theme"] {
  try {
    const theme = localStorage.getItem("ft-theme");
    if (theme === "light" || theme === "dark") return theme;
  } catch {}
  return "system";
}

function applyTheme(theme: Preferences["theme"]) {
  document.documentElement.dataset.theme =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
}

async function getIdentity() {
  const res = await fetch("/auth/session", {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (res.status === 401) return { user: null, expired: true };
  if (!res.ok) throw Error();
  return (await res.json()) as { user: User | null; expired?: boolean };
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [phase, setPhase] = useState<
    "loading" | "ready" | "offline" | "logout" | "logout-error"
  >(cloud ? "loading" : "ready");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const writing = useRef(false);
  const userId = user?.id ?? null;
  const mode = !cloud ? "local" : user ? "user" : "guest";
  const prefs = profile?.preferences;
  const openLogin = useCallback(() => setPanel("login"), []);
  const openMenu = useCallback(() => setPanel("menu"), []);
  const openSettings = useCallback((tab: Tab = "account") => setPanel(tab), []);

  const syncProfile = useCallback(async (changes?: Changes) => {
    if (writing.current) return false;
    const seq = ++revision.current;
    if (changes) {
      writing.current = true;
      setSaving(true);
    }
    try {
      const res = await fetch("/api/account", {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
        ...(changes && {
          method: "PATCH",
          body: JSON.stringify(changes),
          headers: { "Content-Type": "application/json" },
        }),
      });
      if (seq !== revision.current) return false;
      if (res.status === 401) {
        window.dispatchEvent(new Event("ft:unauthorized"));
        throw Error();
      }
      if (!res.ok) throw Error();
      const data: Profile = await res.json();
      if (seq !== revision.current) return false;
      setProfile(data);
      setProblem("");
      return true;
    } catch {
      if (seq === revision.current)
        setProblem(
          changes
            ? "Chưa lưu được thay đổi. Vui lòng thử lại."
            : "Chưa đồng bộ được tài khoản. Kiểm tra kết nối rồi thử lại.",
        );
      return false;
    } finally {
      if (changes) {
        writing.current = false;
        setSaving(false);
      }
    }
  }, []);
  const refreshAccount = useCallback(async () => {
    if (userId) await syncProfile();
  }, [userId, syncProfile]);

  useEffect(() => {
    if (!cloud) return;
    let active = true;
    const check = async () => {
      try {
        const { user: identity, expired } = await getIdentity();
        if (!active) return;
        const url = new URL(location.href);
        const result = url.searchParams.get("auth");
        if (result) {
          url.searchParams.delete("auth");
          history.replaceState(history.state, "", url);
        }
        if (result === "signed-in" && identity) notifyTabs();
        if (expired) {
          clearPrivateState();
          notifyTabs();
        }
        setUser(identity);
        if (identity) {
          if (!(await syncProfile())) throw Error();
        } else if (expired || (result && Object.hasOwn(authMessages, result))) {
          setNotice(authMessages[expired ? "expired" : result!]);
          setPanel("login");
        }
        if (active) setPhase("ready");
      } catch {
        if (active) setPhase("offline");
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [syncProfile]);

  useEffect(() => {
    if (!cloud || phase !== "ready") return;
    let active = true,
      checking = false;
    const reload = () => {
      active = false;
      document.documentElement.style.visibility = "hidden";
      clearPrivateState();
      location.reload();
    };
    const changed = (event: StorageEvent) => {
      if (event.key === switchKey) reload();
    };
    const verify = async () => {
      if (checking || !active || document.hidden) return;
      checking = true;
      try {
        const { user: next, expired } = await getIdentity();
        if (!active) return;
        if ((next?.id ?? null) !== userId || expired) {
          if (!next && userId) {
            document.documentElement.style.visibility = "hidden";
            notifyTabs();
            clearPrivateState();
            location.replace("/?auth=expired");
          } else reload();
        } else if (next) await refreshAccount();
      } catch {
        if (active)
          setProblem("Mất kết nối. FinTrace sẽ đồng bộ lại khi có mạng.");
      } finally {
        checking = false;
      }
    };
    const hide = (ev: PageTransitionEvent) => {
      if (ev.persisted) document.documentElement.style.visibility = "hidden";
    };
    const show = (ev: PageTransitionEvent) => {
      if (ev.persisted) location.reload();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    window.addEventListener("online", verify);
    window.addEventListener("ft:unauthorized", verify);
    document.addEventListener("visibilitychange", verify);
    const timer = window.setInterval(verify, 5 * 60 * 1000);
    return () => {
      active = false;
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("online", verify);
      window.removeEventListener("ft:unauthorized", verify);
      document.removeEventListener("visibilitychange", verify);
      window.clearInterval(timer);
    };
  }, [phase, userId, refreshAccount]);

  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      applyTheme(userId ? prefs?.theme || "system" : storedTheme());
      if (userId && prefs)
        try {
          sessionStorage.setItem(
            "ft-account:theme",
            document.documentElement.dataset.theme!,
          );
        } catch {}
    };
    update();
    document.documentElement.dataset.motion = prefs?.reduced_motion
      ? "reduced"
      : "normal";
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [prefs, userId]);

  async function logout() {
    setPhase("logout");
    setPanel(null);
    setProfile(null);
    setUser(null);
    revision.current++;
    clearPrivateState();
    try {
      const res = await fetch("/auth/logout", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      const { revoked } = await res.json();
      notifyTabs();
      location.replace(revoked ? "/" : "/?auth=revocation-pending");
    } catch {
      setPhase("logout-error");
    }
  }

  function toggleTheme() {
    const theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    if (user) {
      if (!saving)
        void syncProfile({ preferences: { theme } }).then((ok) => {
          if (!ok) openSettings("display");
        });
      return;
    }
    applyTheme(theme);
    try {
      localStorage.setItem("ft-theme", theme);
    } catch {}
  }

  if (phase !== "ready") {
    const retry = phase === "offline" || phase === "logout-error";
    return (
      <main className="account-wait">
        <span className="account-dot" />
        <p role="status">
          {
            {
              loading: "Đang kết nối FinTrace…",
              offline:
                "Không thể kết nối dịch vụ tài khoản. Kiểm tra mạng hoặc cấu hình đăng nhập.",
              logout: "Đang đăng xuất…",
              "logout-error":
                "Chưa thể đăng xuất. Kiểm tra kết nối rồi thử lại.",
            }[phase]
          }
        </p>
        {retry && (
          <button
            type="button"
            className="primary"
            onClick={() =>
              phase === "offline" ? location.reload() : void logout()
            }
          >
            Thử lại
          </button>
        )}
        {phase === "offline" && user && (
          <button type="button" onClick={logout}>
            Đăng xuất
          </button>
        )}
      </main>
    );
  }

  const name =
    profile?.display_name || user?.display_name || user?.email || "Khách";
  return (
    <Context.Provider
      value={{
        mode,
        userId,
        user,
        name,
        usage: profile?.usage ?? null,
        detail: prefs?.detail || "standard",
        reducedMotion: !!prefs?.reduced_motion,
        openLogin,
        openMenu,
        openSettings,
        refreshAccount,
        toggleTheme,
      }}
    >
      {children}
      {panel && (
        <AccountDialog
          panel={panel}
          close={() => {
            setPanel(null);
            setNotice("");
          }}
          logout={logout}
          notice={notice}
          problem={problem}
          prefs={prefs || {}}
          save={syncProfile}
          saving={saving}
        />
      )}
    </Context.Provider>
  );
}

export function Avatar({ size = 34 }: { size?: number }) {
  const { name, user } = useAccount();
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="account-avatar"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {user?.avatar_url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Restricted Google origin, no proxy or referrer.
        <img
          src={user.avatar_url}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          alt=""
          onError={() => setFailed(true)}
        />
      ) : user ? (
        name.charAt(0).toUpperCase()
      ) : (
        <UserRound size={18} />
      )}
    </span>
  );
}

export function AccountButton({
  sidebar = false,
  onOpen,
}: {
  sidebar?: boolean;
  onOpen?: () => void;
}) {
  const { mode, user, name, openMenu, openLogin } = useAccount();
  if (mode === "local") return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={
        "account-entry " +
        (sidebar ? "account-side" : "account-compact") +
        (user ? "" : " guest")
      }
      aria-label={user ? "Menu tài khoản " + name : "Đăng nhập"}
      onClick={() => {
        onOpen?.();
        if (user) openMenu();
        else openLogin();
      }}
    >
      {sidebar || user ? <Avatar /> : <LogIn size={17} />}
      {sidebar ? (
        <>
          <span>
            <b>{name}</b>
            <small>
              {user
                ? "Quản lý tài khoản"
                : "Đăng nhập để lưu tài liệu và hội thoại"}
            </small>
          </span>
          <ChevronUp size={16} />
        </>
      ) : (
        !user && <span>Đăng nhập</span>
      )}
    </button>
  );
}
