import { NextRequest, NextResponse } from "next/server";
import { accountServer, failed } from "@/lib/account-server";

export async function GET(request: NextRequest) {
  const client = accountServer(request);
  if (!client) return failed();
  if (!client.signed) return client.finish(NextResponse.json({ user: null }));
  try {
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error && (!error.status || error.status >= 500 || error.status === 429))
      return failed();
    if (!user) return client.finish(failed(401), true);
    const { avatar_url, full_name } = user.user_metadata;
    return client.finish(
      NextResponse.json({
        user: {
          id: user.id,
          email: user.email,
          provider: user.app_metadata.provider,
          display_name: typeof full_name === "string" ? full_name : "",
          avatar_url:
            typeof avatar_url === "string" &&
            /^https:\/\/lh\d+\.googleusercontent\.com\//.test(avatar_url)
              ? avatar_url
              : null,
        },
      }),
    );
  } catch {
    return failed();
  }
}
