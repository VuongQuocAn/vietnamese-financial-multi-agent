"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export default function GraphMenuLink() {
  const current = useSearchParams();
  const query = new URLSearchParams();
  for (const key of ["filing", "document", "attempt", "session", "run"]) {
    const value = current.get(key);
    if (value) query.set(key, value);
  }
  const path = usePathname();
  const document = path.match(/^\/evidence\/([^/]+)$/)?.[1];
  if (document && current.has("attempt")) query.set("document", document);
  return (
    <Link
      prefetch={false}
      aria-current={path === "/graph" ? "page" : undefined}
      href={query.size ? "/graph?" + query : "/graph"}
    >
      Đồ thị EF-EG
    </Link>
  );
}
