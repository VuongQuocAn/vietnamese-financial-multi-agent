import { Suspense } from "react";
import GraphMenuLink from "@/components/graph-menu-link";
import Link from "next/link";
import type { Metadata } from "next";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "DACNTT · Hỏi đáp có bằng chứng",
  description: "EO local demo",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <nav className="app-nav" aria-label="Không gian làm việc">
          <b>DACNTT</b>
          <Link href="/">Hội thoại</Link>
          <Link href="/documents">Tài liệu</Link>
          <Suspense fallback={<Link href="/graph">Khám phá EF-EG</Link>}>
            <GraphMenuLink />
          </Suspense>
        </nav>
        {children}
      </body>
    </html>
  );
}
