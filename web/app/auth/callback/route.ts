import { NextRequest, NextResponse } from "next/server";
import {
  accountServer,
  failed,
  returnCookie,
  returnPath,
  site,
} from "@/lib/account-server";

export async function GET(request: NextRequest) {
  const client = accountServer(request);
  if (!client) return failed();
  const target = new URL(
    returnPath(request.cookies.get(returnCookie)?.value),
    site,
  );
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  let status = params.get("error") === "access_denied" ? "cancelled" : "failed";
  if (code && !params.has("error")) {
    try {
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (!error && data.session) status = "signed-in";
    } catch {
      status = "offline";
    }
  }
  target.searchParams.set("auth", status);
  const response = NextResponse.redirect(target, 303);
  response.cookies.delete(returnCookie);
  return client.finish(response);
}
