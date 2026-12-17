import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

export const site = process.env.FINTRACE_SITE_URL || "http://127.0.0.1:3080";
export const cloud = process.env.NEXT_PUBLIC_FINTRACE_MODE === "cloud";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cookie = {
  path: "/",
  httpOnly: true,
  secure: site.startsWith("https:"),
  sameSite: "lax" as const,
};
export const returnCookie = "ft-auth-return";

export function canPost(request: NextRequest) {
  return (
    request.headers.get("origin") === site &&
    request.headers.get("host") === new URL(site).host
  );
}

export function privateResponse(response: NextResponse) {
  response.headers.set(
    "Cache-Control",
    "private, no-store, no-cache, max-age=0, must-revalidate",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

// An unavailable project or upstream gateway is not proof the session expired.
export function invalidSession(error: { status?: number; code?: string }) {
  return error.status === 401 || [
    "bad_jwt", "session_expired", "session_not_found", "refresh_token_not_found",
    "refresh_token_already_used", "user_not_found",
  ].includes(error.code ?? "");
}

export function failed(status = 503) {
  return privateResponse(
    NextResponse.json(
      {
        error: {
          code: status === 401 ? "SESSION_EXPIRED" : "AUTH_UNAVAILABLE",
          message:
            status === 401
              ? "Phiên đã hết hạn. Hãy đăng nhập lại."
              : "Chưa kết nối được dịch vụ tài khoản.",
        },
      },
      { status },
    ),
  );
}

// Preserve a report or conversation, never an arbitrary redirect or OAuth parameters.
export function returnPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.length > 1024) return "/";
  const [path, query] = value.split("?");
  if (
    !/^\/(?:chat|documents(?:\/[\w-]+)?|graph|evidence(?:\/[\w-]+)*)?$/.test(
      path,
    )
  )
    return "/";
  const params = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(query))
    if (
      [
        "session",
        "run",
        "page",
        "history",
        "example",
        "library",
        "document",
        "attempt",
        "filing",
        "node",
        "citation",
      ].includes(k) &&
      /^[\w.-]{1,128}$/.test(v)
    )
      params.set(k, v);
  return path + (params.size ? "?" + params : "");
}

export function accountServer(request: NextRequest) {
  if (!cloud || !url || !key || !URL.canParse(url) || !URL.canParse(site))
    return null;
  const writes: Parameters<SetAllCookies>[0] = [];
  const authKey = "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token";
  const incoming = request.cookies.getAll();
  const sessionCookies = incoming.filter(
    ({ name }) => name === authKey || name.startsWith(authKey + "."),
  );
  const { auth } = createServerClient(url, key, {
    cookieOptions: cookie,
    cookies: {
      encode: "tokens-only",
      getAll: () => incoming,
      setAll: (changes) => {
        writes.push(...changes);
      },
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
          signal: AbortSignal.timeout(9000),
        }),
    },
  });
  return {
    auth,
    signed: sessionCookies.length > 0,
    finish(response: NextResponse, clear = false) {
      for (const { name, value, options } of writes)
        response.cookies.set(name, value, options);
      if (clear) {
        for (const { name } of [...sessionCookies, ...writes])
          response.cookies.set(name, "", { ...cookie, maxAge: 0 });
      }
      return privateResponse(response);
    },
  };
}
