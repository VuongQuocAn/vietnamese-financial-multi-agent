import { NextRequest, NextResponse } from "next/server";
import {
  accountServer,
  canPost,
  cookie,
  failed,
  returnCookie,
  returnPath,
  site,
} from "@/lib/account-server";

export async function POST(request: NextRequest) {
  const client = accountServer(request);
  if (!client) return failed();
  if (!canPost(request)) return failed(403);
  try {
    const form = await request.formData();
    const target = returnPath(String(form.get("next")));
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: site + "/auth/callback",
        skipBrowserRedirect: true,
      },
    });
    if (error || !data.url) return failed();
    const response = NextResponse.json({ url: data.url });
    response.cookies.set(returnCookie, target, { ...cookie, maxAge: 600 });
    return client.finish(response);
  } catch {
    return failed();
  }
}
