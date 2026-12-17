import { NextRequest, NextResponse } from "next/server";
import {
  accountServer,
  cloud,
  failed,
  privateResponse,
  invalidSession,
  canPost,
} from "@/lib/account-server";

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("authorization");
  headers.delete("cookie");
  headers.set("x-fintrace-mode", cloud ? "cloud" : "local");
  const forward = () =>
    privateResponse(NextResponse.next({ request: { headers } }));
  const admin = /^\/admin(?:\/|$)/.test(request.nextUrl.pathname);
  const denied = () =>
    privateResponse(NextResponse.redirect(new URL("/chat", request.url)));
  if (!cloud) return admin ? denied() : forward();
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !canPost(request))
    return failed(403);
  if (request.method === "GET" && request.nextUrl.pathname === "/api/health")
    return forward();
  // A deliberate public session never forwards or refreshes the personal cookie.
  // Graph POST is read-only. FastAPI still checks public document identifiers.
  if (!admin && request.nextUrl.searchParams.get("ft_guest") === "1") {
    const graph = request.method === "POST" &&
      /^\/api\/reports\/[^/]+\/[^/]+\/graph$/.test(request.nextUrl.pathname);
    return ["GET", "HEAD"].includes(request.method) || graph ? forward() : failed(403);
  }
  const client = accountServer(request);
  if (!client) return admin ? denied() : failed();
  if (!client.signed) return admin ? denied() : forward();
  try {
    // Only FastAPI authenticates the bearer. Never use the cookie's user for access decisions.
    const {
      data: { session },
      error,
    } = await client.auth.getSession();
    if (error && !invalidSession(error))
      return admin ? denied() : failed();
    if (!session?.access_token)
      return client.finish(admin ? denied() : failed(401), true);
    headers.set("authorization", "Bearer " + session.access_token);
    if (admin) {
      const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
      const response = await fetch(new URL("/api/access", backend), {
        headers: { authorization: "Bearer " + session.access_token },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok || (await response.json()).admin !== true)
        return client.finish(denied());
      headers.delete("authorization");
    }
    return client.finish(forward());
  } catch {
    return admin ? denied() : failed();
  }
}
export const config = { matcher: ["/api/:path*", "/admin/:path*"] };
