import { test, expect } from "@playwright/test";

// Against a running Next server. All document, account and model calls stay in the fixture.
const origin = "http://127.0.0.1:" + (process.env.FINTRACE_TEST_PORT || "3000");
const question = "Doanh thu thuần là bao nhiêu?";
const session = { id: "mock", title: "Hội thoại thử", scope: "personal" };
const identity = { user: { id: "fixture", display_name: "Kiểm thử" } };
const profile = {
  preferences: {},
  access: {
    ocr: true,
    qa: true,
    ocr_enabled: true,
    qa_enabled: true,
    pdf_mb: 20,
  },
  usage: {
    documents: 0,
    document_limit: 10,
    ocr_used: 0,
    ocr_limit: 20,
    qa_used: 0,
    qa_limit: 10,
  },
};

test("PDF scope, one waiting question, refresh and explicit partial consent", async ({
  page,
}) => {
  const docs: {
    id: string;
    filename: string;
    stage: string;
    qa_ready: boolean;
  }[] = [];
  const turns: {
    question: string;
    documents?: string[];
    client_key: string;
  }[] = [];
  const run = {
    id: "turn",
    session: session.id,
    question,
    state: "waiting_document",
    result: null,
  };
  const posts: string[] = [];
  await page.route("**/auth/session", (r) => r.fulfill({ json: identity }));
  await page.route("**/api/**", async (r) => {
    const path = new URL(r.request().url()).pathname.slice(4);
    if (r.request().method() === "POST") posts.push(path);
    if (path === "/health") return r.fulfill({ json: { status: "ready" } });
    if (path === "/account") return r.fulfill({ json: profile });
    if (path === "/sessions")
      return r.fulfill({
        json: [
          {
            ...session,
            reports: docs.map((d) => ({
              document: d.id,
              stage: d.stage,
              qa_ready: d.qa_ready,
            })),
          },
        ],
      });
    if (path === "/sessions/mock/runs")
      return r.fulfill({ json: turns.some((t) => t.question) ? [run] : [] });
    if (path === "/runs/turn/events")
      return r.fulfill({
        contentType: "text/event-stream",
        body: 'event: waiting\ndata: {"reason":"partial"}\n\n',
      });
    if (path === "/runs/turn/continue") {
      run.state = "queued";
      return r.fulfill({ json: run });
    }
    if (path === "/documents") {
      const raw = r.request().postDataBuffer()!.toString();
      const turn = JSON.parse(
        raw.split('name="turn"\r\n\r\n')[1].split("\r\n")[0],
      );
      turns.push(turn);
      const doc = {
        id: String(docs.length + 1),
        filename: "Mẫu.pdf",
        stage: "ready",
        qa_ready: true,
      };
      docs.push(doc);
      return r.fulfill({
        json: { ...doc, run: turn.question ? { id: run.id } : undefined },
      });
    }
    if (path.startsWith("/documents/")) {
      const doc = docs.find((d) => d.id === path.split("/")[2]);
      return r.fulfill({
        json: {
          ...doc,
          page_count: 2,
          state: "completed",
          scope: "personal",
          metadata: { accepted: false },
          coverage: {
            partial: true,
            total_pages: 2,
            verified_pages: [1],
            missing_pages: [2],
          },
        },
      });
    }
    return r.fulfill({ status: 404 });
  });
  await page.goto(origin + "/chat?session=mock");
  const input = page.locator('input[type="file"]');
  const pdf = (name: string) => ({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7"),
  });
  await expect(page.locator("#question")).toBeEnabled();
  await input.setInputFiles(pdf("A.pdf"));
  await page.locator(".send-btn").click();
  await expect(page.locator(".chat-file")).toHaveCount(1);
  expect(turns[0].question).toBe("");
  await expect(page.locator("#question")).toBeEnabled();
  await input.setInputFiles([pdf("B.pdf"), pdf("C.pdf")]);
  await page.locator("#question").fill(question);
  await page.locator(".send-btn").click();
  const confirm = page.getByRole("button", {
    name: "Hỏi trên phần đã xác minh",
  });
  await expect(confirm).toBeVisible();
  expect(turns.map((t) => t.question)).toEqual(["", "", question]);
  expect(turns.at(-1)?.documents).toEqual(["1", "2"]);
  expect(new Set(turns.map((t) => t.client_key)).size).toBe(3);
  await page.reload();
  await expect(confirm).toBeVisible();
  expect(posts).toEqual(["/documents", "/documents", "/documents"]);
  await confirm.click();
  await expect(page.locator(".progress-link")).toBeVisible();
  expect(posts.slice(3)).toEqual(["/runs/turn/continue"]);
});

test("explicit Guest mode never reads personal history even with an account cookie", async ({
  page,
  context,
}) => {
  await context.addCookies([
    { url: origin, name: "fixture", value: "signed-in" },
  ]);
  const requests: string[] = [];
  await page.route("**/auth/session", (r) => {
    requests.push("identity");
    return r.fulfill({ json: identity });
  });
  await page.route("**/api/**", (r) => {
    const url = new URL(r.request().url());
    if (url.pathname === "/api/health")
      return r.fulfill({ json: { status: "ready" } });
    requests.push(
      url.searchParams.get("ft_guest") === "1" ? url.pathname : "private",
    );
    if (url.pathname === "/api/sessions")
      return r.fulfill({ json: [{ ...session, scope: "public" }] });
    if (url.pathname === "/api/documents")
      return r.fulfill({ json: { items: [], total: 0, offset: 0 } });
    return r.fulfill({ json: [] });
  });
  await page.goto(origin + "/chat?guest=1");
  await page.locator(".sample-note,#question").first().waitFor();
  test.skip(
    (await page.locator("#question").isVisible()) &&
      !(await page.locator(".account-entry").count()),
    "Cloud build only",
  );
  await expect(page.locator(".sample-note")).toBeVisible();
  await page.reload();
  await expect(page.locator(".sample-note")).toBeVisible();
  await page.goto(origin + "/documents?guest=1");
  await expect.poll(() => requests.includes("/api/documents")).toBe(true);
  await page.reload({ waitUntil: "networkidle" });
  expect(
    requests.filter((s) => s === "/api/documents").length,
  ).toBeGreaterThanOrEqual(2);
  expect(requests).not.toContain("private");
  expect(requests).not.toContain("identity");
});
