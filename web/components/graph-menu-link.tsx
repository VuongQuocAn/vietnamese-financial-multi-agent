"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export default function GraphMenuLink() {
  const current = useSearchParams();
  const query = new URLSearchParams({ scope: "report" });
  for (const key of ["filing", "document", "attempt", "session", "run"]) {
    const value = current.get(key);
    if (value) query.set(key, value);
  }
  const document = usePathname().match(/^\/evidence\/([^/]+)$/)?.[1];
  if (document && current.has("attempt")) query.set("document", document);
  return <Link href={"/graph?" + query}>Khám phá EF-EG</Link>;
}
