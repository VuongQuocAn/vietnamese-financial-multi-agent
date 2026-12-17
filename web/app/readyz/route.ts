// Only the Next.js process is probed. The API can scale to zero independently.
export function GET() {
  return Response.json({ status: "ready" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
