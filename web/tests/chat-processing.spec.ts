import { test, expect, type Page } from "@playwright/test";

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

async function mockUpload(
  page: Page,
  interrupt?: "create" | "upload" | "response" | "first" | "tabs",
  hasSession = true,
) {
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
    client_key: "",
    session: session.id,
    question,
    state: "waiting_document",
    result: null,
  };
  const posts: string[] = [];
  const scope = page.context();
  await scope.route("**/auth/session", (r) => r.fulfill({ json: identity }));
  await scope.route("**/api/**", async (r) => {
    const path = new URL(r.request().url()).pathname.slice(4);
    if (r.request().method() === "POST") posts.push(path);
    if (path === "/health") return r.fulfill({ json: { status: "ready" } });
    if (path === "/account") return r.fulfill({ json: profile });
    if (path === "/sessions" && r.request().method() === "POST") {
      if (interrupt === "create") return;
      hasSession = true;
      return r.fulfill({ json: session });
    }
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
          { ...session, id: "other", title: "Phiên khác" },
        ].filter((row) => hasSession || row.id !== session.id),
      });
    if (path === "/sessions/other/runs") return r.fulfill({ json: [] });
    if (path === "/sessions/mock/runs")
      return r.fulfill({ json: run.client_key ? [run] : [] });
    if (path === "/runs/turn/events")
      return r.fulfill({
        contentType: "text/event-stream",
        body: 'event: waiting\ndata: {"reason":"partial"}\n\n',
      });
    if (path === "/runs/turn/cancel")
      return r.fulfill({
        json: {
          ...run,
          state: "technical_failure",
          result: { status: "technical_failure", cancelled: true, citations: [] },
        },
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
      if (interrupt === "first" && turns.length === 1) return;
      if (interrupt === "tabs" && turns.length >= 2) return;
      if (interrupt === "upload" && turns.length === 2) return;
      if (turn.question) {
        run.question = turn.question;
        run.client_key = turn.client_key;
      }
      const doc = {
        id: String(docs.length + 1),
        filename: "Mẫu.pdf",
        stage: "ready",
        qa_ready: true,
      };
      docs.push(doc);
      if (interrupt === "response" && turns.length === 2) return r.abort();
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
  const input = page.locator('input[type="file"]');
  const pdf = (name: string) => ({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7"),
  });
  return { turns, posts, input, pdf };
}

test("PDF scope, one waiting question, refresh and explicit partial consent", async ({
  page,
}) => {
  const { turns, posts, input, pdf } = await mockUpload(page);
  await page.goto(origin + "/chat?session=mock");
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

test("reload before session creation preserves edits over the example and prior session", async ({
  page,
}) => {
  const { posts, input, pdf } = await mockUpload(page, "create", false);
  await page.goto(origin + "/chat?session=other");
  const field = page.locator("#question");
  await expect(field).toBeEnabled();
  await field.fill("Nội dung cũ");
  await page.goto(origin + "/chat?example=3");
  await expect(field).toBeEnabled();
  await field.fill(question);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf")]);
  await page.locator(".send-btn").click();
  await expect.poll(() => posts.length).toBe(1);
  await page.reload();
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue(question);
  await expect(page.locator(".upload-review")).toContainText("A.pdf, B.pdf");
  await expect(page.locator(".send-btn")).toBeDisabled();
  await page.getByRole("button", { name: "Đã kiểm tra tệp" }).click();
  await expect(page.locator(".send-btn")).toBeEnabled();
  expect(posts).toEqual(["/sessions"]);
});

test("reload mid-upload preserves a prefilled question and requires explicit review", async ({
  page,
}) => {
  const { posts, turns, input, pdf } = await mockUpload(page, "upload", false);
  await page.goto(origin + "/chat?example=3");
  const field = page.locator("#question");
  await expect(field).toBeEnabled();
  const draft = await field.inputValue();
  expect(draft).not.toBe("");
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf")]);
  await page.locator(".send-btn").click();
  await expect.poll(() => turns.length).toBe(2);
  await page.reload();
  await expect(field).toHaveValue(draft);
  await expect(page.locator(".upload-review")).toContainText("B.pdf");
  await expect(page.locator(".send-btn")).toBeDisabled();
  await field.press("Enter");
  await input.setInputFiles(pdf("B.pdf"));
  await page.getByRole("button", { name: "Đã kiểm tra tệp" }).click();
  await expect(page.locator(".send-btn")).toBeEnabled();
  expect(posts).toEqual(["/sessions", "/documents", "/documents"]);
  await page.locator(".send-btn").click();
  await expect(page.locator(".pending-qa")).toBeVisible();
  expect(turns[2]).toEqual(turns[1]);
  expect(turns[2].documents).toEqual(["1"]);
  expect(turns[2].question).toBe(draft);
  await page.reload();
  await expect(page.locator(".pending-qa")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(page.locator(".upload-review")).toHaveCount(0);
  expect(posts.slice(3)).toEqual(["/documents"]);
});

test("interruption before the final PDF retains the draft and remaining names on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { posts, turns, input, pdf } = await mockUpload(page, "upload");
  await page.goto(origin + "/chat?session=mock");
  const field = page.locator("#question");
  await expect(field).toBeEnabled();
  const draft = question.repeat(60);
  await field.fill(draft);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf"), pdf("C.pdf")]);
  await field.press("Enter");
  await expect.poll(() => turns.length).toBe(2);
  await page.reload();
  await expect(field).toHaveValue(draft);
  await expect(page.locator(".upload-review")).toContainText("B.pdf, C.pdf");
  await expect(page.locator(".send-btn")).toBeDisabled();
  expect(turns.every((turn) => !turn.question)).toBe(true);
  expect(posts).toEqual(["/documents", "/documents"]);
});

test("reconnect matches the accepted turn, preserves later edits and allows cancellation", async ({
  page,
}) => {
  const { posts, input, pdf } = await mockUpload(page, "response");
  await page.goto(origin + "/chat?session=mock");
  const field = page.locator("#question");
  await expect(field).toBeEnabled();
  await field.fill(question);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf")]);
  await page.locator(".send-btn").click();
  await expect(page.locator(".upload-review")).toBeVisible();
  await field.fill("Câu hỏi tiếp theo");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator(".pending-qa")).toBeVisible();
  await expect(field).toHaveValue("Câu hỏi tiếp theo");
  await expect(page.locator(".upload-review,.pending-file")).toHaveCount(0);
  await page.locator(".session-item", { hasText: "Phiên khác" }).click();
  await expect(field).toHaveValue("");
  await page.locator(".session-item", { hasText: session.title }).click();
  await expect(field).toHaveValue("Câu hỏi tiếp theo");
  await page.getByRole("button", { name: "Hủy câu hỏi" }).click();
  await expect(page.locator(".answer-state")).toHaveText("Đã hủy");
  expect(posts).toEqual(["/documents", "/documents", "/runs/turn/cancel"]);
});

test("two different PDFs with matching file metadata both reach the server", async ({
  page,
}) => {
  const { turns, input } = await mockUpload(page);
  await page.goto(origin + "/chat?session=mock");
  await page.locator("#question").fill(question);
  for (const bytes of ["%PDF-1.7 A", "%PDF-1.7 B"]) {
    await input.evaluate((el: HTMLInputElement, bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], "Same.pdf", {
        type: "application/pdf",
        lastModified: 1000,
      }));
      el.files = transfer.files;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, bytes);
  }
  await expect(page.locator(".pending-file")).toHaveCount(2);
  await page.locator(".send-btn").click();
  await expect(page.locator(".pending-qa")).toBeVisible();
  expect(turns.map((t) => t.question)).toEqual(["", question]);
  expect(turns[1].documents).toEqual(["1"]);
});

test("late acknowledgement must not discard a replacement PDF of the same size", async ({
  page,
}) => {
  const { input, pdf, posts } = await mockUpload(page, "response");
  await page.goto(origin + "/chat?session=mock");
  await page.locator("#question").fill(question);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf")]);
  await page.locator(".send-btn").click();
  await expect(page.locator(".upload-review")).toBeVisible();
  await page.getByRole("button", { name: "Bỏ B.pdf" }).click();
  await input.setInputFiles({ ...pdf("B.pdf"), buffer: Buffer.from("%PDF-1.6") });
  await expect(page.locator(".pending-file")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator(".pending-qa")).toBeVisible();
  await expect(page.locator(".pending-file")).toHaveCount(1);
  expect(posts).toEqual(["/documents", "/documents"]);
});

test("first PDF interrupted before acknowledgement still lists every file", async ({
  page,
}) => {
  const { turns, input, pdf, posts } = await mockUpload(page, "first");
  await page.goto(origin + "/chat?session=mock");
  const field = page.locator("#question");
  await field.fill(question);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf"), pdf("C.pdf")]);
  await field.press("Enter");
  await expect.poll(() => turns.length).toBe(1);
  await page.reload();
  await expect(field).toHaveValue(question);
  await expect(page.locator(".upload-review")).toContainText("A.pdf, B.pdf, C.pdf");
  await expect(page.locator(".send-btn")).toBeDisabled();
  expect(posts).toEqual(["/documents"]);
});

test("duplicated tab retries the same outstanding upload with the original key", async ({
  page,
}) => {
  const { turns, input, pdf } = await mockUpload(page, "tabs");
  await page.goto(origin + "/chat?session=mock");
  await page.locator("#question").fill(question);
  await input.setInputFiles([pdf("A.pdf"), pdf("B.pdf")]);
  await page.locator(".send-btn").click();
  await expect.poll(() => turns.length).toBe(2);
  const popup = page.waitForEvent("popup");
  await page.evaluate(() => { window.open(location.href); });
  const copy = await popup;
  await page.reload();
  for (const tab of [page, copy]) {
    await expect(tab.locator(".upload-review")).toContainText("B.pdf");
    await expect(tab.locator("#question")).toHaveValue(question);
    await tab.locator('input[type="file"]').setInputFiles(pdf("B.pdf"));
    await tab.getByRole("button", { name: "Đã kiểm tra tệp" }).click();
    await expect(tab.locator(".send-btn")).toBeEnabled();
  }
  expect(turns).toHaveLength(2);
  await Promise.all([page, copy].map((tab) => tab.locator(".send-btn").click()));
  await expect.poll(() => turns.length).toBe(4);
  expect(turns[2]).toEqual(turns[1]);
  expect(turns[3]).toEqual(turns[1]);
  expect(turns[1].documents).toEqual(["1"]);
  await copy.close();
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
    if (url.pathname === "/api/sessions/mock/runs")
      return r.fulfill({
        json: Array.from({ length: 5 }, (_, i) => ({
          id: "sample" + (i + 1),
          session: session.id,
          question: question + " " + (i + 1),
          state: "done",
          result: null,
        })),
      });
    if (url.pathname.endsWith("/events"))
      return r.fulfill({
        contentType: "text/event-stream",
        body: "event: waiting\ndata: {}\n\n",
      });
    if (url.pathname === "/api/documents")
      return r.fulfill({ json: { items: [], total: 0, offset: 0 } });
    return r.fulfill({ json: [] });
  });
  await page.goto(origin + "/chat?guest=1&sample=2");
  await page.locator(".sample-note,#question").first().waitFor();
  test.skip(
    (await page.locator("#question").isVisible()) &&
      !(await page.locator(".account-entry").count()),
    "Cloud build only",
  );
  await expect(page.locator(".sample-note")).toBeVisible();
  await expect(
    page.locator("#turn-sample2.active-turn .answer-header"),
  ).toBeInViewport();
  await page.reload();
  await expect(
    page.locator("#turn-sample2.active-turn .answer-header"),
  ).toBeInViewport();
  await page.goto(origin + "/chat?guest=1&sample=2&run=sample3");
  await expect(
    page.locator("#turn-sample3.active-turn .answer-header"),
  ).toBeInViewport();
  await page.goto(origin + "/documents?guest=1&theme=dark");
  await expect.poll(() => requests.includes("/api/documents")).toBe(true);
  await page.reload({ waitUntil: "networkidle" });
  expect(
    requests.filter((s) => s === "/api/documents").length,
  ).toBeGreaterThanOrEqual(2);
  const chat = page.locator('header.site-head nav a[href^="/chat"]').first();
  await expect(chat).toHaveAttribute("href", "/chat?guest=1");
  await chat.click();
  await expect(page.locator(".sample-note")).toBeVisible();
  await page.reload();
  await expect(page.locator(".sample-note")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('a[href^="/graph?"]').first()).toHaveAttribute(
    "href",
    /[?&]guest=1(?:&|$)/,
  );
  expect(requests).not.toContain("private");
  expect(requests).not.toContain("identity");
});
