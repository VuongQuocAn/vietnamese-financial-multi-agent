"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  BookOpen,
  FolderOpen,
  MessageSquare,
  Plus,
  PanelRight,
  Paperclip,
  Sparkles,
} from "lucide-react";
import { ChatModelPicker } from "@/components/chat-model-picker";
import Attachment from "@/components/chat-attachment";
import { AnswerCitations } from "@/components/citation-preview";
import Flow from "@/components/flow";
import {
  api,
  FlowEvent,
  Presentation,
  Run,
  Session,
  stateLabel,
} from "@/lib/api";

export default function Chat() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [session, setSession] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);
  const [sourceFocus, setSourceFocus] = useState<{
    run: string;
    number: number;
    seq: number;
  } | null>(null);
  const [selected, setSelected] = useState("");
  const [events, setEvents] = useState<FlowEvent[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [showFlow, setShowFlow] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitLock = useRef(false);
  const pane = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const activeSession = useRef("");
  const selection = useRef(0);
  const [away, setAway] = useState(false);
  function jump() {
    follow.current = true;
    if (pane.current) pane.current.scrollTop = pane.current.scrollHeight;
    setAway(false);
  }
  const scope = sessions.find((s) => s.id === session);
  const model = scope?.model || "gpt-4o-mini";
  const current = runs.find((r) => r.id === selected);
  const busy = runs.some((r) =>
    ["waiting_document", "queued", "running"].includes(r.state),
  );
  const pickSession = useCallback(
    async (id: string, target?: string, keepDraft = false) => {
      const change = ++selection.current;
      const rows = await api<Run[]>(`/sessions/${id}/runs`);
      if (change !== selection.current) return;
      const chosen =
        target && rows.some((r) => r.id === target)
          ? target
          : rows.at(-1)?.id || "";
      if (id !== activeSession.current) {
        follow.current = true;
        if (!keepDraft) {
          setFiles([]);
          setQuestion("");
        }
        setAway(false);
      }
      activeSession.current = id;
      setSession(id);
      setRuns(rows);
      setSelected(chosen);
      setEvents([]);
      setError("");
      const params = new URLSearchParams({
        session: id,
        ...(chosen ? { run: chosen } : {}),
      });
      history.replaceState(null, "", `/?${params}`);
      localStorage.setItem("eo-session", id);
    },
    [],
  );
  useEffect(() => {
    let alive = true;
    api<Session[]>("/sessions")
      .then(async (rows) => {
        if (!alive) return;
        if (window.innerWidth < 901) setShowFlow(false);
        setSessions(rows);
        const params = new URLSearchParams(location.search);
        const id = params.get("session") || localStorage.getItem("eo-session");
        const found = rows.find((s) => s.id === id) || rows[0];
        if (found) await pickSession(found.id, params.get("run") || undefined);
      })
      .catch((e) => setError(e.message));
    return () => {
      alive = false;
    };
  }, [pickSession]);
  useEffect(() => {
    if (!selected) return;
    const source = new EventSource(`/api/runs/${selected}/events`);
    source.onmessage = (e) => {
      if (source.readyState === EventSource.CLOSED) return;
      const event = JSON.parse(e.data) as FlowEvent;
      if (event.phase === "start")
        setRuns((old) =>
          old.some(
            (r) =>
              r.id === selected &&
              ["waiting_document", "queued"].includes(r.state),
          )
            ? old.map((r) =>
                r.id === selected ? { ...r, state: "running" } : r,
              )
            : old,
        );
      setEvents((old) =>
        old.some((x) => x.seq === event.seq) ? old : [...old, event],
      );
    };
    source.addEventListener("finished", () => {
      source.close();
      api<Run>(`/runs/${selected}`)
        .then((updated) =>
          setRuns((old) => old.map((r) => (r.id === updated.id ? updated : r))),
        )
        .catch((e) => setError(e.message));
    });
    source.onerror = () => {
      /* EventSource reconnects; it never submits a run. */
    };
    return () => source.close();
  }, [selected]);
  const backgroundRun = runs.find(
    (r) =>
      r.id !== selected &&
      ["waiting_document", "queued", "running"].includes(r.state),
  )?.id;
  useEffect(() => {
    if (!backgroundRun) return;
    const source = new EventSource(`/api/runs/${backgroundRun}/events`);
    source.addEventListener("finished", () => {
      source.close();
      api<Run>(`/runs/${backgroundRun}`)
        .then((row) =>
          setRuns((old) => old.map((r) => (r.id === row.id ? row : r))),
        )
        .catch((e) => setError(e.message));
    });
    return () => source.close();
  }, [backgroundRun]);
  useEffect(() => {
    if (follow.current && pane.current)
      pane.current.scrollTop = pane.current.scrollHeight;
  }, [runs, sending]);
  async function newSession() {
    setSending(true);
    try {
      const row = await api<Session>("/sessions", { method: "POST" });
      setSessions((old) => [row, ...old]);
      await pickSession(row.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function ensureSession() {
    if (session) return session;
    const row = await api<Session>("/sessions", { method: "POST" });
    setSessions((old) => [row, ...old]);
    await pickSession(row.id, undefined, true);
    return row.id;
  }
  async function chooseModel(value: string) {
    setSending(true);
    try {
      const id = await ensureSession();
      await api("/sessions/" + id, {
        method: "PATCH",
        body: JSON.stringify({ model: value }),
      });
      setSessions((old) =>
        old.map((s) => (s.id === id ? { ...s, model: value } : s)),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if ((!question.trim() && !files.length) || busy || sending || submitLock.current)
      return;
    submitLock.current = true;
    setSending(true);
    setError("");
    try {
      const id = await ensureSession();
      const key = "eo-pending-" + id;
      const signature = JSON.stringify([
        question,
        model,
        files.map(f => [f.name,f.size,f.lastModified]),
        scope?.reports?.map(r => r.document),
      ]);
      const old = JSON.parse(localStorage.getItem(key) || "null");
      const pending =
        old?.signature === signature
          ? old
          : { signature, client_key: crypto.randomUUID(), uploads: files.map(() => crypto.randomUUID()) };
      localStorage.setItem(key, JSON.stringify(pending));
      const failures: string[] = [];
      const failedFiles: File[] = [];
      for (const [idx,file] of files.entries()) {
        try {
          setUploading(true);
          const data = new FormData();
          data.append("file", file);
          data.append(
            "turn",
            JSON.stringify({
              session: id,
              question: "",
              model,
              client_key: pending.uploads[idx],
            }),
          );
          const response = await fetch("/api/documents", {
            method: "POST",
            body: data,
          });
          const uploaded = await response.json();
          if (!response.ok)
            throw Error(uploaded.error?.message || "Tải PDF thất bại");
          if (!uploaded.id) throw Error("Chưa nhận được mã báo cáo");
        } catch (e) {
          failedFiles.push(file);
          failures.push(file.name + " · " + (e as Error).message);
        }
      }
      setSessions(await api<Session[]>("/sessions"));
      if (failures.length) { setFiles(failedFiles); throw Error(failures.join(" / ")); }
      let run: Run | undefined;
      if (question.trim())
        run = await api<Run>("/sessions/" + id + "/runs", {
          method: "POST",
          body: JSON.stringify({
            question,
            client_key: pending.client_key,
            model,
            document: pending.document,
          }),
        });
      setSessions(await api<Session[]>("/sessions"));
      localStorage.removeItem(key);
      setQuestion("");
      setFiles([]);
      await pickSession(id, run?.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitLock.current = false;
      setSending(false);
      setUploading(false);
    }
  }
  const pendingPresentations = runs
    .filter((r) => r.presentation?.state === "pending")
    .map((r) => r.id)
    .join(",");
  useEffect(() => {
    if (!pendingPresentations) return;
    let alive = true;
    async function refresh() {
      for (const id of pendingPresentations.split(",")) {
        try {
          const data = await api<Presentation>("/runs/" + id + "/presentation");
          if (alive && data && data.state !== "pending")
            setRuns((rows) =>
              rows.map((r) => (r.id === id ? { ...r, presentation: data } : r)),
            );
        } catch {
          /* Continue polling the saved result after a transient error. */
        }
      }
    }
    const timer = setInterval(refresh, 650);
    void refresh();
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [pendingPresentations]);
  async function explain(id: string) {
    try {
      const data = await api<Presentation>("/runs/" + id + "/presentation", {
        method: "POST",
      });
      setRuns((rows) =>
        rows.map((r) => (r.id === id ? { ...r, presentation: data } : r)),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function selectRun(run: Run) {
    if (selected === run.id) return;
    setSelected(run.id);
    setEvents([]);
    history.replaceState(
      null,
      "",
      `/?${new URLSearchParams({ session: run.session, run: run.id })}`,
    );
  }
  return (
    <div className={`demo-shell ${showFlow ? "" : "hide-flow"}`}>
      <aside className="session-panel">
        <Link className="brand" href="/">
          <span className="brand-symbol">E</span>
          <div>
            Evidence<span>DACNTT · Financial QA</span>
          </div>
        </Link>
        <button className="new-session" onClick={newSession}>
          <Plus size={17} /> Cuộc trò chuyện mới
        </button>
        <p className="section-label">LỊCH SỬ HỘI THOẠI</p>
        <nav aria-label="Danh sách phiên">
          {sessions.map((s) => (
            <button
              key={s.id}
              className={`session-item ${s.id === session ? "selected" : ""}`}
              onClick={() =>
                pickSession(s.id).catch((e) => setError(e.message))
              }
            >
              <MessageSquare size={15} />
              <span>{s.title}</span>
            </button>
          ))}
        </nav>
        <div className="session-footer">
          <span className="status-dot" /> Chạy trên máy của bạn
          <br />
          <small>{model || "Đang kết nối server…"}</small>
        </div>
      </aside>
      <main className="chat-panel">
        <header className="chat-header">
          <div>
            <p className="eyebrow">TRỢ LÝ BÁO CÁO TÀI CHÍNH</p>
            <h1>Hỏi đáp có bằng chứng</h1>
          </div>
          <button
            className="icon-button"
            aria-label="Mở hoặc thu luồng xử lý"
            onClick={() => setShowFlow((v) => !v)}
          >
            <PanelRight size={20} />
          </button>
        </header>
        <div style={{maxHeight:"32vh",overflowY:"auto"}}>
          {(scope?.reports || []).map(r => (
            <Attachment key={r.document} id={r.document} removeDisabled={sending || busy} onRemove={async () => {
              try {
                await api(`/sessions/${session}/documents/${r.document}`, {method: "DELETE"});
                setSessions(await api<Session[]>("/sessions"));
              } catch (e) { setError((e as Error).message); }
            }} />
          ))}
        </div>
        <div
          className="chat-scroll"
          ref={pane}
          tabIndex={0}
          aria-label="Tin nhắn"
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current =
              el.scrollHeight - el.clientHeight - el.scrollTop < 32;
            setAway(!follow.current);
          }}
        >
          {!runs.length && !scope?.document && (
            <section className="welcome">
              <div className="welcome-icon">
                <Sparkles size={28} />
              </div>
              <h2>Bắt đầu từ một câu hỏi.</h2>
              <p>
                Tra cứu, nối dữ kiện hoặc tính toán.
                <br />
                Mỗi kết luận đi cùng nguồn và quá trình xác minh.
              </p>
              <button
                onClick={() =>
                  setQuestion(
                    "Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là bao nhiêu?",
                  )
                }
              >
                <BookOpen size={18} />
                <span>Hỏi về cổ tức của ADC năm 2023</span>
                <ArrowUp size={16} />
              </button>
            </section>
          )}
          {runs.map((r, i) => (
            <article
              className={`turn ${r.id === selected ? "active-turn" : ""}`}
              key={r.id}
            >
              <button className="turn-selector" onClick={() => selectRun(r)}>
                Lượt {i + 1} · Xem luồng xử lý
              </button>
              <div className="question-bubble">{r.question}</div>
              {r.resolved !== r.question && (
                <details className="resolved-question">
                  <summary>Câu hỏi đủ nghĩa được gửi vào runtime</summary>
                  {r.resolved}
                </details>
              )}
              <div className="answer-row">
                <span className="answer-avatar">E</span>
                <div className="answer-content">
                  <p className={`answer-state ${r.result?.status || r.state}`}>
                    {stateLabel(r.result?.status || r.state)}
                    {r.result?.replay_of && " · Phát lại từ phản hồi đã lưu"}
                  </p>
                  {r.result?.answer ? (
                    <AnswerCitations
                      run={r}
                      index={i}
                      onSource={(n) => {
                        selectRun(r);
                        setSourceFocus({
                          run: r.id,
                          number: n,
                          seq: Date.now(),
                        });
                      }}
                    />
                  ) : (
                    <div className="answer-text" data-testid={`answer-${i}`}>
                      {r.result?.detail ||
                        (r.result?.status === "blocked" && r.result.obligations?.map(o=>o.reason).filter(Boolean).join(" ")) ||
                        (r.state === "waiting_document"
                          ? "Câu hỏi đã lưu. Sẽ chạy khi chỉ mục báo cáo sẵn sàng."
                          : ["queued", "running"].includes(r.state)
                            ? "Đang đối chiếu với báo cáo tài chính…"
                            : "Chưa có câu trả lời được xác minh.")}
                    </div>
                  )}
                  {r.result?.answer &&
                    !!r.result.citations?.length &&
                    (!r.presentation ? (
                      <button
                        type="button" className="chat-secondary explain-action"
                        onClick={() => explain(r.id)}
                      >
                        <Sparkles size={14} aria-hidden="true" /> Soạn lời giải thích
                      </button>
                    ) : r.presentation.state === "pending" ? (
                      <small role="status">Đang soạn giải thích…</small>
                    ) : r.presentation.state === "fallback" ? (
                      <small>Đang hiển thị đáp án đã xác minh.</small>
                    ) : null)}
                  <small className="turn-model">
                    {r.model || "gpt-4o-mini"}
                  </small>
                  {!!r.result?.api && (
                    <p className="run-meta">
                      {r.result.route} ·{" "}
                      {r.result.api
                        .reduce((s, a) => s + (a.usage?.total_tokens || 0), 0)
                        .toLocaleString()}{" "}
                      token ·{" "}
                      {r.result.api.length &&
                      r.result.api.every((a) => a.cost_usd != null)
                        ? r.result.api
                            .reduce((s, a) => s + Number(a.cost_usd), 0)
                            .toFixed(6) + " USD ước tính"
                        : "Chi phí chưa xác định"}{" "}
                      · {r.result.seconds?.toFixed(1)} s
                    </p>
                  )}
                </div>
              </div>
            </article>
          ))}
          {sending && question.trim() && <p role="status">Đang gửi câu hỏi…</p>}
        </div>
        <div className="composer-area">
          {away && (
            <button className="jump-latest" onClick={jump}>
              ↓ Về tin mới nhất
            </button>
          )}
          {error && (
            <p role="alert" className="error-banner">
              {error}
            </p>
          )}
          {files.map((file,i) => (
            <div className="pending-file" key={i}>
              {file.name} ·{" "}
              {uploading ? "Đang tải lên" : "Đính kèm cho lượt tiếp theo"}{" "}
              <button
                disabled={sending}
                onClick={() => setFiles(files.filter((_,n) => n !== i))}
                aria-label="Bỏ tệp"
              >
                ×
              </button>
            </div>
          ))}
          <form onSubmit={send} className="composer">
            <input
              hidden
              ref={fileInput}
              type="file"
              multiple
              accept="application/pdf,.pdf"
              aria-label="Chọn báo cáo PDF"
              onChange={(e) => {
                setFiles(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <textarea
              rows={1}
              aria-label="Câu hỏi"
              placeholder="Hỏi về báo cáo, chỉ tiêu hoặc một phép so sánh…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="composer-tools">
              <div className="attachment-tools">
                <button
                  type="button"
                  className="chat-secondary attach-btn"
                  aria-label="Đính kèm báo cáo PDF"
                  title="Chọn PDF từ máy"
                  disabled={busy || sending}
                  onClick={() => fileInput.current?.click()}
                >
                  <Paperclip size={18} />
                </button>
                <Link className="chat-secondary library-btn" href={session ? `/documents?session=${session}` : "/documents"}>
                  <FolderOpen size={16} aria-hidden="true" /> Chọn từ Tài liệu
                </Link>
              </div>
              <ChatModelPicker value={model} disabled={sending} onChange={chooseModel} />
              <button
                type="submit" className="send-btn"
                aria-label={files.length && !question.trim() ? "Đính kèm tệp đã chọn" : "Gửi câu hỏi"}
                disabled={(!question.trim() && !files.length) || busy || sending}
              >
                <ArrowUp size={20} />
              </button>
            </div>
          </form>
          <p>
            Đáp án lấy từ nguồn đã đọc. Phần chưa chứng minh sẽ được giữ lại là
            thiếu.
          </p>
        </div>
      </main>
      <Flow
        key={selected}
        run={current}
        events={events}
        focus={sourceFocus?.run === selected ? sourceFocus : null}
      />
    </div>
  );
}
