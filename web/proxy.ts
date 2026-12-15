import { NextRequest, NextResponse } from "next/server";
import {
  accountServer,
  cloud,
  failed,
  privateResponse,
  canPost,
} from "@/lib/account-server";

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("authorization");
  headers.delete("cookie");
  headers.set("x-fintrace-mode", cloud ? "cloud" : "local");
  const forward = () =>
    privateResponse(NextResponse.next({ request: { headers } }));
  if (!cloud) return forward();
  const client = accountServer(request);
  if (!client) return failed();
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !canPost(request))
    return failed(403);
  if (!client.signed) return forward();
  try {
    // Only FastAPI authenticates the bearer. Never use the cookie's user for access decisions.
    const {
      data: { session },
      error,
    } = await client.auth.getSession();
    if (error && (!error.status || error.status >= 500 || error.status === 429))
      return failed();
    if (!session?.access_token) return client.finish(failed(401), true);
    headers.set("authorization", "Bearer " + session.access_token);
    return client.finish(forward());
  } catch {
    return failed();
  }
}
export const config = { matcher: "/api/:path*" };
