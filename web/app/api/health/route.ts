// Public readiness only. Never forward cookies, caller headers, query strings or redirects.
const portfolio = "https://wonderful-sand-0384b3900.4.azurestaticapps.net";

export async function GET(request: Request) {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const cloud = process.env.NEXT_PUBLIC_FINTRACE_MODE === "cloud";
  if (cloud && request.headers.get("origin") === portfolio) {
    headers.set("Access-Control-Allow-Origin", portfolio);
  }
  const pending = () => Response.json({ status: "starting" }, { status: 202, headers });
  try {
    const origin = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
    const response = await fetch(new URL("/api/health", origin), {
      cache: "no-store",
      headers: { "x-fintrace-mode": cloud ? "cloud" : "local" },
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
    });
    if ([408, 502, 503, 504].includes(response.status)) return pending();
    if (response.ok) {
      const data = await response.json();
      if (data.status === "ready")
        return Response.json(cloud ? { status: "ready", runner: data.runner, mode: "cloud" } : data, { headers });
      if (data.status === "starting") return pending();
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") return pending();
  }
  return Response.json({ status: "unavailable" }, { status: 503, headers });
}
