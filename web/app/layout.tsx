import type { Metadata } from "next";
import Navigation from "@/components/navigation";
import { brand } from "@/lib/brand";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-500.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/latin-700.css";
import "./globals.css";
import "./agents.css";
import { AccountProvider } from "@/components/account";
import "@/components/account.css";

export const metadata: Metadata = {
  title: brand + " · Trợ lý phân tích báo cáo tài chính",
  description:
    "Hỏi về báo cáo tài chính tiếng Việt, xem phép tính và mở nguồn của từng kết luận.",
};
// Apply the palette before first paint, including on direct PDF links.
const colorMode = `try {
  const params = new URLSearchParams(location.search);
  const guest = params.get("guest") === "1" && /^\\/(chat|documents|graph|evidence)(?:\\/|$)/.test(location.pathname);
  const theme = params.get("theme");
  if (guest && (theme === "light" || theme === "dark")) {
    sessionStorage.setItem("ft-guest:theme", theme);
    params.delete("theme");
    history.replaceState(history.state, "", location.pathname + "?" + params + location.hash);
  }
  document.documentElement.dataset.theme = sessionStorage.getItem(guest ? "ft-guest:theme" : "ft-account:theme")
    || localStorage.getItem("ft-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
} catch {}`;
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: colorMode }} />
      </head>
      <body>
        <AccountProvider>
          <Navigation />
          {children}
        </AccountProvider>
      </body>
    </html>
  );
}
