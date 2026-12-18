"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ChevronUp, LogIn, UserRound } from "lucide-react";
import Link from "next/link";
import { portfolio } from "@/lib/brand";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { WorkspaceStart, connectWorkspace, type Startup } from "./workspace-start";

const BackgroundJobs = dynamic(() =>
  import("@/app/chat/background-jobs").then(module => module.BackgroundJobs),
  { ssr: false },
);

const AccountDialog = dynamic(() =>
  import("./account-dialog").then((module) => module.AccountDialog),
);

export type Preferences = {
  theme: "light" | "dark" | "system";
  reduced_motion: boolean;
  detail: "short" | "standard" | "detail";
};
export type Tab = "account" | "display" | "data" | "usage";
export type Panel = Tab | "login" | "menu" | "access";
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
export type Access = {
  admin: boolean;
  status:
    | "user"
    | "pending"
    | "approved"
    | "rejected"
    | "expired"
    | "revoked"
    | "suspended";
  qa: boolean;
  ocr: boolean;
  jobs_enabled?: boolean;
  qa_enabled: boolean;
  ocr_enabled: boolean;
  ocr_max_usd_per_request?: number;
  expires_at: string | null;
  pdf_mb: number;
  request_status: "pending" | "approved" | "rejected" | null;
};
export type Profile = {
  access: Access;
  display_name: string;
  preferences: Partial<Preferences>;
  usage: Usage;
};
type Changes = Partial<Pick<Profile, "display_name" | "preferences">>;
type AccessAction = "qa" | "upload" | "metadata" | "ocr";
type Account = {
  mode: "local" | "guest" | "user";
  publicOnly: boolean;
  userId: string | null;
  user: User | null;
  name: string;
  access: Access | null;
  usage: Usage | null;
  openAccess: () => void;
  allowAction: (action: AccessAction) => boolean;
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

// Keep explicit public demos isolated on reload and when opening another tab.
export function WorkspaceLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  // Startup also renders the brand link before the provider mounts.
  const account = useContext(Context);
  // A home transition remounts the account provider. The public landing
  // also works before the startup screen has established an identity.
  if (href === "/" && cloud && (!account || account.publicOnly)) {
    return <Link {...props} href={portfolio + "/"} prefetch={false} />;
  }
  if (account?.publicOnly && /^\/(chat|documents|graph|evidence)(?:[/?]|$)/.test(href)) {
    href += (href.includes("?") ? "&" : "?") + "guest=1";
  }
  return <Link {...props} href={href} />;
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
    const guest = new URLSearchParams(location.search).get("guest") === "1";
    const theme = (guest && sessionStorage.getItem("ft-guest:theme")) || localStorage.getItem("ft-theme");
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
  // A transition away from the landing page opens a fresh workspace session.
  const home = usePathname() === "/";
  return <Session key={home ? "home" : "workspace"} home={home}>{children}</Session>;
}

function Session({ children, home }: { children: ReactNode; home: boolean }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [phase, setPhase] = useState<
    Startup | "ready" | "logout" | "logout-error"
  >(home ? "ready" : "connecting");
  const [publicOnly, setPublicOnly] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const writing = useRef(false);
  const userId = user?.id ?? null;
  const mode = !cloud ? "local" : user ? "user" : "guest";
  const prefs = profile?.preferences;
  const access = profile?.access ?? null;
  const usage = profile?.usage ?? null;
  const openAccess = useCallback(() => setPanel("access"), []);
  const router = useRouter();
  const openLogin = useCallback(async () => {
    if (home) {
      try {
        if ((await getIdentity()).user) {
          router.push("/chat");
          return;
        }
      } catch {
        setNotice(authMessages.offline);
      }
    }
    setPanel("login");
  }, [home, router]);
  const openMenu = useCallback(() => setPanel("menu"), []);
  const openSettings = useCallback((tab: Tab = "account") => setPanel(tab), []);

  function allowAction(action: AccessAction) {
    if (mode === "local") return true;
    if (mode === "guest") {
      openLogin();
      return false;
    }
    if (
      !access ||
      !usage ||
      (access.expires_at && Date.parse(access.expires_at) <= Date.now()) ||
      !(action === "qa" ? access.qa : access.ocr)
    ) {
      openAccess();
      return false;
    }
    // Resume may only need cached pages. The server checks the quota at each paid call.
    if (
      access.jobs_enabled === false ||
      (action === "qa" &&
        (!access.qa_enabled || usage.qa_used >= usage.qa_limit)) ||
      (action !== "qa" && !access.ocr_enabled) ||
      (action === "upload" &&
        (usage.ocr_used >= usage.ocr_limit || usage.documents >= usage.document_limit))
    ) {
      openSettings("usage");
      return false;
    }
    return true;
  }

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
    const controller = new AbortController();
    let active = true;
    const check = async () => {
      const url = new URL(location.href);
      if (home) {
        const result = url.searchParams.get("auth");
        if (result && cloud) {
          url.searchParams.delete("auth");
          history.replaceState(history.state, "", url);
          if (result === "signed-in") router.replace("/chat?auth=signed-in");
          else if (Object.hasOwn(authMessages, result)) {
            setNotice(authMessages[result]);
            setPanel("login");
          }
        }
        return;
      }
      const connection = await connectWorkspace(controller.signal, () => {
        if (active) setPhase("warming");
      });
      if (!active) return;
      if (connection !== "ready") {
        setPhase(connection);
        return;
      }
      if (!cloud) {
        setPhase("ready");
        return;
      }
      if (/^\/(chat|documents|graph|evidence)(?:\/|$)/.test(url.pathname) && url.searchParams.get("guest") === "1") {
        document.documentElement.dataset.ftGuest = "true";
        setPublicOnly(true);
        setPhase("ready");
        return;
      }
      setPhase("identity");
      try {
        const { user: identity, expired } = await getIdentity();
        if (!active) return;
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
        if (active) setPhase(navigator.onLine ? "offline" : "disconnected");
      }
    };
    void check();
    return () => {
      active = false;
      controller.abort();
      delete document.documentElement.dataset.ftGuest;
    };
  }, [home, router, syncProfile]);

  useEffect(() => {
    if (!cloud || phase !== "ready" || home || publicOnly) return;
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
        } else if (next && !writing.current) {
          const requested = revision.current + 1;
          const synced = await syncProfile();
          if (!synced && active && revision.current === requested)
            setPhase(navigator.onLine ? "offline" : "disconnected");
        }
      } catch {
        if (active && userId) setPhase(navigator.onLine ? "offline" : "disconnected");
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
    if (userId) window.addEventListener("focus", verify);
    window.addEventListener("online", verify);
    window.addEventListener("ft:unauthorized", verify);
    document.addEventListener("visibilitychange", verify);
    return () => {
      active = false;
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("focus", verify);
      window.removeEventListener("online", verify);
      window.removeEventListener("ft:unauthorized", verify);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [home, publicOnly, phase, userId, syncProfile]);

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
      if (publicOnly) sessionStorage.setItem("ft-guest:theme", theme);
      else localStorage.setItem("ft-theme", theme);
    } catch {}
  }

  if (phase !== "ready") {
    if (phase !== "logout" && phase !== "logout-error")
      return <WorkspaceStart stage={phase} />;
    const retry = phase === "logout-error";
    return (
      <main className="account-wait">
        <span className="account-dot" />
        <p role="status">
          {
            {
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
            onClick={() => void logout()}
          >
            Thử lại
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
        publicOnly,
        userId,
        user,
        name,
        usage,
        access,
        openAccess,
        allowAction,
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
      {!home && mode !== "guest" && (
        <BackgroundJobs key={userId} prefix={userId ? "ft-account:" + userId + ":" : ""} />
      )}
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
  const { mode, user, name, openMenu, openLogin, publicOnly } = useAccount();
  if (mode === "local") return null;
  if (publicOnly)
    return (
      <a href="/chat?auth=resume" className={"account-entry guest " + (sidebar ? "account-side" : "account-compact")}
        aria-label="Đang xem demo công khai. Kết nối lại tài khoản">
        {sidebar ? <Avatar /> : <LogIn size={17} />}
        {sidebar ? <span><b>Chế độ khách</b><small>Kết nối lại tài khoản</small></span> : <span>Kết nối lại</span>}
      </a>
    );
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
