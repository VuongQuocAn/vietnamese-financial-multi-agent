import Link from "next/link";
import { portfolio } from "@/lib/brand";
import { ArrowLeft, RefreshCw, WifiOff } from "lucide-react";
import { AgentIcon } from "./agent-icon";
import { Brand, Mark } from "./navigation";
import "./workspace-start.css";

export type Startup = "connecting" | "warming" | "unavailable" | "disconnected" | "identity" | "offline";

export async function connectWorkspace(
  signal: AbortSignal,
  warming: () => void,
): Promise<"ready" | "unavailable" | "disconnected"> {
  // GET only. A cold ingress may hold one request or reject it immediately.
  const deadline = AbortSignal.timeout(110000);
  for (const delay of [0, 800, 1600, 3200, 6400, 10000, 12000, 12000]) {
    if (delay) {
      warming();
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        const stop = () => {
          clearTimeout(timer);
          resolve();
        };
        signal.addEventListener("abort", stop, { once: true });
        deadline.addEventListener("abort", stop, { once: true });
      });
    }
    if (signal.aborted || deadline.aborted) break;
    if (!navigator.onLine) return "disconnected";
    const slow = setTimeout(() => {
      if (!signal.aborted && !deadline.aborted) warming();
    }, 2000);
    try {
      const response = await fetch("/api/health", {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.any([signal, deadline, AbortSignal.timeout(50000)]),
      });
      if (response.ok) {
        const { status } = await response.json();
        if (status === "ready") return "ready";
        if (status !== "starting") return "unavailable";
      } else if (![408, 500, 502, 503, 504].includes(response.status)) {
        return "unavailable";
      }
    } catch {
      if (!navigator.onLine) return "disconnected";
    } finally {
      clearTimeout(slow);
    }
    if (signal.aborted || deadline.aborted) break;
  }
  return "unavailable";
}

const copy = {
  connecting: ["Đang mở FinTrace…", "Kết nối với không gian làm việc."],
  warming: ["Đang khởi động FinTrace…", "Lần mở đầu tiên có thể mất một chút thời gian. Bạn sẽ tự động vào khi mọi thứ sẵn sàng."],
  identity: ["Đã kết nối FinTrace", "Đang kiểm tra phiên đăng nhập…"],
  disconnected: ["Bạn đang ngoại tuyến", "Hãy kiểm tra kết nối mạng rồi thử lại."],
  unavailable: ["Chưa thể mở FinTrace", "Dịch vụ tạm thời chưa phản hồi. Hãy thử lại sau ít phút."],
  offline: ["Chưa kết nối được tài khoản", "Bạn vẫn có thể xem các báo cáo mẫu. Tài liệu và lịch sử cá nhân vẫn được giữ riêng."],
};

export function WorkspaceStart({ stage }: { stage: Startup }) {
  const error = ["unavailable", "disconnected", "offline"].includes(stage);
  const phase = error ? "idle" : "active";
  const [title, detail] = copy[stage];
  return (
    <main className="workspace-start" data-stage={stage}>
      <Brand />
      <div className="start-circuit" aria-hidden="true">
        <AgentIcon agent="evidence" size={40} phase={phase} />
        <AgentIcon agent="calculator" size={40} phase={phase} />
        <span className="start-mark">
          {stage === "disconnected" ? <WifiOff size={34} /> : <Mark size={42} />}
        </span>
        <AgentIcon agent="reasoning" size={40} phase={phase} />
        <AgentIcon agent="verifier" size={40} phase={phase} />
      </div>
      <div role="status" aria-live="polite">
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {error && (
        <div className="start-actions">
          {stage === "offline" && (
            <a className="primary" href="/chat?guest=1">Xem demo công khai</a>
          )}
          <button
            type="button"
            className={stage === "offline" ? "button" : "primary"}
            onClick={() => location.reload()}
          >
            <RefreshCw size={16} aria-hidden="true" /> Thử lại
          </button>
        </div>
      )}
      {process.env.NEXT_PUBLIC_FINTRACE_MODE === "cloud" && (error || stage === "warming") && (
        <a className="button" href={portfolio + "/#demo"} rel="noreferrer">
          Đọc hội thoại mẫu ngay
        </a>
      )}
      <Link className="start-home" href={process.env.NEXT_PUBLIC_FINTRACE_MODE === "cloud" ? portfolio + "/" : "/"} prefetch={false}>
        <ArrowLeft size={16} aria-hidden="true" /> Về trang chủ
      </Link>
    </main>
  );
}
