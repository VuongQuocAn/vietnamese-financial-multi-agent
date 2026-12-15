import { NextRequest, NextResponse } from "next/server";
import {
  accountServer,
  canPost,
  failed,
  returnCookie,
} from "@/lib/account-server";

export async function POST(request: NextRequest) {
  const client = accountServer(request);
  if (!client) return failed();
  if (!canPost(request)) return failed(403);
  let revoked = false;
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    revoked = !error;
  } catch {
    /* Clear cookies even if remote revocation could not be confirmed. */
  }
  const response = NextResponse.json({ revoked });
  response.cookies.delete(returnCookie);
  return client.finish(response, true);
}
