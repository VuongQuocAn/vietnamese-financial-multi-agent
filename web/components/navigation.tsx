"use client";
import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import GraphMenuLink from "./graph-menu-link";
import { brand, repository } from "@/lib/brand";

export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="mark"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 40 40"
    >
      <path
        fill="currentColor"
        d="M2 11A9 9 0 0 1 11 2h27l-6 8H13a3 3 0 0 0-3 3v17l-8 8z"
      />
      <path fill="#398bff" d="M14 15h16l-6 8h-2v8l-8 7z" />
      <circle cx="33" cy="31" r="5" fill="#00a6ae" />
    </svg>
  );
}
export function Brand() {
  return (
    <Link className="brand" aria-label={brand + " · Trang chủ"} href="/">
      <Mark />
      {brand}
    </Link>
  );
}
export function ThemeButton() {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("ft-theme", next);
    } catch {}
  }
  return (
    <button
      className="icon-button theme-button"
      title="Đổi giao diện sáng / tối"
      aria-label="Đổi giao diện sáng / tối"
      type="button"
      onClick={toggle}
    >
      <Moon size={19} />
      <Sun size={20} />
    </button>
  );
}
export default function Navigation() {
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const home = path === "/";
  useEffect(() => {
    const onHide = () =>
      document.documentElement.classList.toggle("paused", document.hidden);
    onHide();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  if (path === "/chat") return null;
  const links = home ? (
    <>
      <a href="#demo">Cách hoạt động</a>
      <a href="#agents">Đồ thị EF-EG</a>
      <a href={repository} rel="noopener noreferrer" target="_blank">
        GitHub <ArrowUpRight size={15} />
      </a>
    </>
  ) : (
    <>
      <Link href="/chat">Hội thoại</Link>
      <Link
        href="/documents"
        aria-current={path.startsWith("/documents") ? "page" : undefined}
      >
        Tài liệu
      </Link>
      <Suspense fallback={<Link href="/graph">Đồ thị EF-EG</Link>}>
        <GraphMenuLink />
      </Suspense>
    </>
  );
  return (
    <header className={"site-head" + (home ? " home-head" : "")}>
      <Brand />
      <nav aria-label="Điều hướng chính">{links}</nav>
      <div className="site-actions">
        <ThemeButton />
        {home && (
          <Link className="primary" href="/chat">
            Mở trợ lý <ArrowUpRight size={17} />
          </Link>
        )}
        <button
          className="icon-button open-menu"
          aria-label="Mở điều hướng"
          onClick={() => menu.current?.showModal()}
        >
          <Menu size={21} />
        </button>
      </div>
      <dialog className="site-menu" ref={menu} aria-label="Điều hướng">
        <button
          autoFocus
          className="icon-button"
          onClick={() => menu.current?.close()}
          aria-label="Đóng điều hướng"
        >
          <X size={20} />
        </button>
        <nav onClick={() => menu.current?.close()}>{links}</nav>
      </dialog>
    </header>
  );
}
