import { apiUrl, type Document } from "@/lib/documents";
import {
  useEffectEvent,
  useState,
  useRef,
  useCallback,
  useEffect,
} from "react";
import { api, type Run, type Session, type FlowEvent } from "@/lib/api";
import { useAccount } from "@/components/account";
import { turnSignature } from "@/lib/documents";
import { appendEvent } from "@/lib/agent-state";
import { prompts, demoQuestion } from "@/lib/brand";

import { trackBackground, type Pin, type ChatSession } from "./background-jobs";

type Upload = { file: File; percent?: number };
type Pending = {
  signature?: string;
  client_key?: string;
  files?: string[];
  size?: number;
};
function pendingTurn(key: string): Pending | null {
  return JSON.parse(sessionStorage.getItem(key) || "null");
}

function sendFile(body: FormData, progress: (percent: number) => void) {
  return new Promise<Document & { run?: { id: string } }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.timeout = 235000;
    xhr.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total)
        progress(Math.floor((loaded * 100) / total));
    };
    xhr.onerror = () =>
      reject(
        Error(
          navigator.onLine
            ? "Mất kết nối khi gửi PDF. Kiểm tra hội thoại trước khi thử lại."
            : "Mất Internet. Kết nối lại và kiểm tra hội thoại.",
        ),
      );
    xhr.ontimeout = () =>
      reject(
        Error(
          "Máy chủ phản hồi quá chậm. Tải lại để kiểm tra trước khi gửi lại.",
        ),
      );
    xhr.onload = () => {
      const data = xhr.response;
      if (xhr.status === 401)
        window.dispatchEvent(new Event("ft:unauthorized"));
      if (xhr.status >= 200 && xhr.status < 300 && data?.id)
        return resolve(data);
      reject(
        Error(
          data?.error?.message ||
            (typeof data?.detail === "string" && data.detail) ||
            (xhr.status === 403
              ? "Tài khoản chưa được phép gửi yêu cầu này. Kiểm tra quyền AI."
              : xhr.status === 503
                ? "Dịch vụ đang khởi động hoặc tạm thời gián đoạn. Kiểm tra lại sau."
                : "Không tải được PDF. Kiểm tra tệp và thử lại."),
        ),
      );
    };
    xhr.send(body);
  });
}

async function finishedRun(id: string) {
  const path = "/runs/" + id;
  try {
    return await api<Run>(path);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 650));
    return api<Run>(path);
  }
}

export function useChat() {
  const {
    mode,
    publicOnly,
    userId,
    usage,
    access,
    allowAction,

    openLogin,
    refreshAccount,
  } = useAccount();
  const prefix =
    mode === "local" ? "" : "ft-account:" + (userId ?? "guest") + ":";
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [session, setSession] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState("");
  const [events, setEvents] = useState<FlowEvent[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState<Upload>();
  const [submitting, setSubmitting] = useState(false);
  const [revision, refresh] = useState(0);
  const [partialRun, setPartialRun] = useState("");
  const [replay, reconnect] = useState(0);
  const [deciding, setDeciding] = useState(false);

  const submitLock = useRef(false);
  const uploadKeys = useRef(new WeakMap<File, string>());
  const [unconfirmed, setUnconfirmed] = useState<string[]>([]);
  const pane = useRef<HTMLDivElement>(null);
  const initialRun = useRef("");
  const follow = useRef(true);
  const requested = useRef(0);
  const activeSession = useRef("");
  const selectedId = useRef("");
  const mounted = useRef(false);
  const [away, setAway] = useState(false);
  function trackScroll(el: HTMLDivElement) {
    follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 36;
    setAway(!follow.current);
  }
  useEffect(() => {
    const el = pane.current;
    if (!el || !away) return;
    const observer = new ResizeObserver(() => {
      if (el.scrollHeight - el.clientHeight - el.scrollTop < 36)
        trackScroll(el);
    });
    observer.observe(el);
    const attachments = el.querySelector(".inline-pdfs");
    if (attachments) observer.observe(attachments);
    return () => observer.disconnect();
  }, [away, session]);
  function jump() {
    follow.current = true;
    if (pane.current) pane.current.scrollTo({ top: pane.current.scrollHeight });
    setAway(false);
  }
  function editQuestion(value: string) {
    const key = prefix + "eo-draft-" + activeSession.current;
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
    setQuestion(value);
  }
  const scope = sessions.find((s) => s.id === session);
  const model = scope?.model || "gpt-4o-mini";
  const current = runs.find((r) => r.id === selected);
  const busy = runs.some((r) =>
    ["waiting_document", "queued", "running"].includes(r.state),
  );
  // A lost response may already have created a turn. Never infer this from text.
  const reconcile = useCallback(
    (id: string, rows: Run[], opening = false) => {
      const key = prefix + "eo-pending-" + id;
      const pending = pendingTurn(key);
      const sent =
        pending?.client_key && rows.find((r) => r.client_key === pending.client_key);
      const draftKey = prefix + "eo-draft-" + id;
      if (sent) {
        sessionStorage.removeItem(key);
        if (sessionStorage.getItem(draftKey) === sent.question)
          sessionStorage.removeItem(draftKey);
        setUnconfirmed([]);
        // A replacement can have identical metadata. Only clear the File actually sent.
        const keys = uploadKeys.current;
        setFiles((old) => old.filter((f) => keys.get(f) !== sent.client_key));
        setError("");
      } else if (opening) setUnconfirmed(pending?.files ?? []);
      if (opening || sent) setQuestion(sessionStorage.getItem(draftKey) || "");
    },
    [prefix],
  );
  const pickSession = useCallback(
    async (id: string, target?: string | number, keepDraft = false) => {
      if (!mounted.current) return;
      const order = ++requested.current;
      const rows = await api<Run[]>(`/sessions/${id}/runs`);
      if (
        order !== requested.current ||
        !mounted.current ||
        location.pathname !== "/chat"
      )
        return;
      const runId = typeof target === "number" ? rows[target - 1]?.id : target;
      if (typeof target === "number") initialRun.current = runId ?? "";
      const chosen =
        runId && rows.some((r) => r.id === runId)
          ? runId
          : rows.at(-1)?.id || "";
      setConnected(true);
      if (id !== activeSession.current) {
        follow.current = true;
        if (keepDraft) {
          for (const key of [prefix + "eo-draft-", prefix + "eo-pending-"]) {
            const value = sessionStorage.getItem(key);
            if (value) sessionStorage.setItem(key + id, value);
            sessionStorage.removeItem(key);
          }
        } else {
          setFiles([]);
          reconcile(id, rows, true);
        }
        setAway(false);
      }
      activeSession.current = id;
      setSession(id);
      setRuns(rows);
      setSelected(chosen);
      if (selectedId.current !== chosen) setEvents([]);
      selectedId.current = chosen;
      setError("");
      const params = new URLSearchParams({
        session: id,
        ...(publicOnly ? { guest: "1" } : {}),
        ...(chosen ? { run: chosen } : {}),
      });
      history.replaceState(null, "", `/chat?${params}`);
      localStorage.setItem(prefix + "eo-session", id);
    },
    [prefix, publicOnly, reconcile],
  );
  useEffect(() => {
    let alive = true;
    mounted.current = true;
    api<ChatSession[]>("/sessions")
      .then(async (rows) => {
        if (!alive) return;

        setSessions(rows);
        const params = new URLSearchParams(location.search);
        if (mode !== "guest" && params.get("draft") === "1") {
          reconcile("", [], true);
          return;
        }
        const example = mode === "guest" ? null : params.get("example");
        if (example === "3") {
          setQuestion(demoQuestion);
          return;
        }
        if (example !== null && prompts[Number(example)]) {
          setQuestion(prompts[Number(example)][1]);
          return;
        }
        const id =
          params.get("session") || localStorage.getItem(prefix + "eo-session");
        const sample = rows.find((s) => s.scope === "public");
        const found =
          mode === "user" && params.get("demo") === "1"
            ? sample
            : (rows.find((s) => s.id === id) ??
              (mode === "guest" ? sample : undefined));
        if (found) {
          const target = params.get("run");
          const sampleId = params.get("sample") || "";
          const sampleIndex =
            publicOnly && found.scope === "public" && /^[1-5]$/.test(sampleId)
              ? Number(sampleId)
              : undefined;
          if (target) initialRun.current = target;
          await pickSession(found.id, target || sampleIndex);
        } else {
          setQuestion(sessionStorage.getItem(prefix + "eo-draft-") || "");
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      mounted.current = false;
      alive = false;
    };
  }, [pickSession, prefix, mode, publicOnly, reconcile]);
  useEffect(() => {
    if (!loading && !sending && mode !== "guest")
      trackBackground(prefix, sessions, session);
  }, [loading, sending, mode, prefix, sessions, session]);

  // Only read the existing turn after a reconnect or a recovery action.
  // Resuming observation never posts a question.
  async function sync(review = false) {
    if (!mounted.current || sending || loading || mode === "guest") return;
    const order = ++requested.current;
    if (review) setSending(true);
    try {
      // Read runs last: a late upload can already be in reports, changing the retry scope.
      const rows = await api<ChatSession[]>("/sessions");
      const latest = session
        ? await api<Run[]>("/sessions/" + session + "/runs")
        : [];
      if (!mounted.current || order !== requested.current || submitLock.current)
        return;
      setSessions(rows);
      if (review) {
        setUnconfirmed([]);
        setError("");
      }
      if (session) {
        reconcile(session, latest);
        setRuns(latest);
        const last = latest.at(-1);
        if (last && last.id !== runs.at(-1)?.id && follow.current)
          selectRun(last);
      }
      refresh((v) => v + 1);
      if (latest.some((r) => r.state === "waiting_document") || !connected)
        reconnect((v) => v + 1);
    } catch (e) {
      if (order === requested.current) setError((e as Error).message);
    } finally {
      if (review) setSending(false);
    }
  }
  const refreshHistory = useEffectEvent(() => void sync());
  useEffect(() => {
    const handler = () => {
      if (!document.hidden) refreshHistory();
    };
    const background = (e: Event) => {
      const rows = (e as CustomEvent<ChatSession[]>).detail;
      setSessions((old) =>
        old.map((s) =>
          s.id === activeSession.current
            ? s
            : (rows.find((r) => r.id === s.id) ?? s),
        ),
      );
    };
    const updated = (e: StorageEvent) => {
      if (e.key === "ft-doc-change") handler();
    };
    window.addEventListener("storage", updated);
    window.addEventListener("online", handler);
    window.addEventListener("ft-background", background);
    document.addEventListener("visibilitychange", handler);
    return () => {
      window.removeEventListener("storage", updated);
      window.removeEventListener("online", handler);
      window.removeEventListener("ft-background", background);
      document.removeEventListener("visibilitychange", handler);
    };
  }, []);
  const onStatus = useCallback((update: Pin) => {
    setSessions((old) =>
      old.map((s) => {
        const current = s.reports?.find((r) => r.document === update.document);
        return current &&
          (current.stage !== update.stage ||
            current.completed_pages !== update.completed_pages ||
            current.qa_ready !== update.qa_ready ||
            current.coverage?.partial !== update.coverage?.partial)
          ? {
              ...s,
              reports: s.reports?.map((r) =>
                r === current ? { ...r, ...update } : r,
              ),
            }
          : s;
      }),
    );
  }, []);
  const resumeObservation = useCallback(() => {
    setPartialRun("");
    reconnect((v) => v + 1);
    localStorage.setItem("ft-doc-change", crypto.randomUUID());
  }, []);
  async function decide(run: Run, action: "continue" | "cancel") {
    if (deciding || activeSession.current !== run.session) return;
    if (action === "continue" && !allowAction("qa")) return;
    setDeciding(true);
    try {
      const updated = await api<Run>("/runs/" + run.id + "/" + action, {
        method: "POST",
      });
      if (activeSession.current !== run.session) return;
      setRuns((old) => old.map((r) => (r.id === run.id ? updated : r)));
      setPartialRun("");
      resumeObservation();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeciding(false);
    }
  }
  useEffect(() => {
    if (!selected) return;
    const source = new EventSource(apiUrl(`/runs/${selected}/events`));
    let live = true;
    source.onopen = () => {
      if (live) setConnected(true);
    };
    source.onmessage = (e) => {
      if (
        !live ||
        selectedId.current !== selected ||
        source.readyState === EventSource.CLOSED
      )
        return;
      let event: FlowEvent;
      try {
        event = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!event || (event.run_id && event.run_id !== selected)) return;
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
      setEvents((old) => appendEvent(old, event, selected));
    };
    source.addEventListener("waiting", (e) => {
      source.close();
      if (!live) return;
      setPartialRun(
        JSON.parse((e as MessageEvent).data).reason === "partial"
          ? selected
          : "",
      );
    });
    source.addEventListener("finished", () => {
      source.close();
      if (!live) return;
      finishedRun(selected)
        .then(
          (updated) =>
            live &&
            setRuns((old) =>
              old.map((r) => (r.id === updated.id ? updated : r)),
            ),
        )
        .catch((e) => {
          if (live) setError(e.message);
        });
    });
    source.onerror = () => {
      if (live) setConnected(false); // EventSource retries the stream only.
    };
    return () => {
      live = false;
      source.close();
    };
  }, [selected, replay]);
  const backgroundRun = runs.find(
    (r) =>
      r.id !== selected &&
      ["waiting_document", "queued", "running"].includes(r.state),
  )?.id;
  useEffect(() => {
    if (!backgroundRun) return;
    let live = true;
    const source = new EventSource(apiUrl(`/runs/${backgroundRun}/events`));
    source.addEventListener("waiting", (e) => {
      source.close();
      if (live)
        setPartialRun(
          JSON.parse((e as MessageEvent).data).reason === "partial"
            ? backgroundRun
            : "",
        );
    });
    source.addEventListener("finished", () => {
      source.close();
      finishedRun(backgroundRun)
        .then(
          (row) =>
            live &&
            setRuns((old) => old.map((r) => (r.id === row.id ? row : r))),
        )
        .catch((e) => {
          if (live) setError(e.message);
        });
    });
    return () => {
      live = false;
      source.close();
    };
  }, [backgroundRun, replay]);
  useEffect(() => {
    if (loading) return;
    if (initialRun.current && pane.current) {
      const target = document.getElementById("turn-" + initialRun.current);
      initialRun.current = "";
      if (
        target &&
        target !== pane.current.querySelector(".turn:last-of-type")
      ) {
        follow.current = false;
        target.scrollIntoView({ block: "start", behavior: "instant" });
        return;
      }
    }
    if (follow.current && pane.current) {
      const latest =
        pane.current.querySelector<HTMLElement>(".turn:last-of-type");
      if (latest && latest.offsetHeight > pane.current.clientHeight)
        latest.scrollIntoView({ block: "start" });
      else pane.current.scrollTop = pane.current.scrollHeight;
    }
  }, [runs, sending, loading]);
  const readOnly =
    mode === "guest" || (mode === "user" && scope?.scope === "public");
  async function changeSession(id: string, title?: string) {
    const path = "/sessions/" + id;
    if (title) {
      const updated = await api<Session>(path, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      });
      setSessions((old) => old.map((s) => (s.id === id ? updated : s)));
      return;
    }
    await api(path, { method: "DELETE" });
    if (!mounted.current) return;
    setSessions((old) => old.filter((s) => s.id !== id));
    sessionStorage.removeItem(prefix + "eo-draft-" + id);
    sessionStorage.removeItem(prefix + "eo-pending-" + id);
    if (localStorage.getItem(prefix + "eo-session") === id)
      localStorage.removeItem(prefix + "eo-session");
    if (activeSession.current !== id) return;
    ++requested.current;
    activeSession.current = "";
    selectedId.current = "";
    setSelected("");
    setSession("");
    setRuns([]);
    setEvents([]);
    setFiles([]);
    setUnconfirmed([]);
    setQuestion(sessionStorage.getItem(prefix + "eo-draft-") || "");
    setAway(false);
    setError("");
    follow.current = true;
    history.replaceState(null, "", "/chat");
  }
  async function removeReport(id: string) {
    if (readOnly) return;
    try {
      await api("/sessions/" + session + "/documents/" + id, {
        method: "DELETE",
      });
      setSessions(await api<ChatSession[]>("/sessions"));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function newSession() {
    if (mode === "guest") return openLogin();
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
    // Before a session ID exists, restore this draft instead of a prior conversation.
    editQuestion(question);
    sessionStorage.setItem(
      prefix + "eo-pending-",
      JSON.stringify({ files: files.length ? files.map((f) => f.name) : unconfirmed }),
    );
    history.replaceState(null, "", "/chat?draft=1");
    const row = await api<Session>("/sessions", { method: "POST" });
    setSessions((old) => [row, ...old]);
    await pickSession(row.id, undefined, true);
    return row.id;
  }
  async function chooseModel(value: string) {
    if (readOnly) return;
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
  const qaNotice =
    !usage || !access?.qa
      ? ""
      : !access.qa_enabled
        ? "Hỏi đáp trực tiếp đang tạm dừng."
        : usage.qa_used >= usage.qa_limit
          ? "Đã hết lượt hỏi AI hôm nay."
          : "";
  const fileLimit =
    !!access?.ocr && !!usage && usage.documents >= usage.document_limit;
  const hasQuestion = !!question.trim();
  const canSend =
    !readOnly &&
    !loading &&
    !busy &&
    !sending &&
    !unconfirmed.length &&
    (hasQuestion || files.length > 0);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend || submitLock.current) return;
    if (hasQuestion && !allowAction("qa")) return;
    if (files.length && !allowAction("upload")) return;
    if (
      files.length &&
      access &&
      usage &&
      files.length > usage.document_limit - usage.documents
    ) {
      setError("Số tệp đã chọn vượt quá số chỗ trống trong thư viện.");
      return;
    }
    let accepted = false;
    submitLock.current = true;
    ++requested.current;
    setSending(true);
    setSubmitting(true);
    setError("");
    try {
      const id = await ensureSession();
      const key = prefix + "eo-pending-" + id;
      const selectedDocs = new Set(scope?.reports?.map((r) => r.document));
      let target: string | undefined;
      for (const [i, file] of files.entries()) {
        if (!mounted.current || activeSession.current !== id) return;
        const prompt = i === files.length - 1 && hasQuestion ? question : "";
        const signature = turnSignature(
          prompt,
          model,
          prompt ? [...selectedDocs] : [],
        );
        const previous = i === 0 ? pendingTurn(key) : null;
        const retry =
          previous?.client_key &&
          previous.signature === signature &&
          previous.files?.[0] === file.name &&
          previous.size === file.size;
        const client_key = (retry && previous.client_key) || crypto.randomUUID();
        uploadKeys.current.set(file, client_key);
        const pending: Pending = {
          signature,
          client_key,
          files: files.slice(i).map((f) => f.name),
          size: file.size,
        };
        sessionStorage.setItem(key, JSON.stringify(pending));
        setUploading({ file });
        const data = new FormData();
        data.append("file", file);
        data.append(
          "turn",
          JSON.stringify({
            session: id,
            question: prompt,
            model,
            client_key: pending.client_key,
            ...(prompt ? { documents: [...selectedDocs] } : {}),
          }),
        );
        const uploaded = await sendFile(data, (percent) =>
          setUploading({ file, percent }),
        );
        if (!mounted.current) return;
        selectedDocs.add(uploaded.id);
        target = uploaded.run?.id;
        setFiles(files.slice(i + 1));
        setSessions((old) =>
          old.map((s) =>
            s.id !== id || s.reports?.some((r) => r.document === uploaded.id)
              ? s
              : {
                  ...s,
                  reports: [
                    ...(s.reports ?? []),
                    {
                      document: uploaded.id,
                      stage: uploaded.stage,
                      qa_ready: uploaded.qa_ready,
                    },
                  ],
                },
          ),
        );
        if (prompt && !target)
          throw Error(
            "Chưa nhận được xác nhận cho câu hỏi. Tải lại hội thoại trước khi gửi lại.",
          );
      }
      if (hasQuestion && !files.length) {
        const signature = turnSignature(question, model, [...selectedDocs]);
        const old = pendingTurn(key);
        const pending =
          old?.client_key && old.signature === signature
            ? old
            : { signature, client_key: crypto.randomUUID() };
        sessionStorage.setItem(key, JSON.stringify(pending));
        if (!mounted.current) return;
        const run = await api<Run>("/sessions/" + id + "/runs", {
          method: "POST",
          body: JSON.stringify({
            question,
            client_key: pending.client_key,
            model,
            documents: [...selectedDocs],
          }),
        });
        target = run.id;
      }
      accepted = true;
      setQuestion("");
      setFiles([]);
      setSubmitting(false);
      sessionStorage.removeItem(prefix + "eo-draft-" + id);
      sessionStorage.removeItem(key);
      const [latest] = await Promise.all([
        api<ChatSession[]>("/sessions"),
        pickSession(id, target),
      ]);
      setSessions(latest);
      localStorage.setItem("ft-doc-change", crypto.randomUUID());
    } catch (e) {
      if (!accepted && files.length) {
        const key = prefix + "eo-pending-" + activeSession.current;
        setUnconfirmed(pendingTurn(key)?.files ?? []);
      }
      setError(
        accepted
          ? "Đã nhận yêu cầu. Không tải được lịch sử mới nhất, hãy tải lại hội thoại."
          : (e as Error).message,
      );
    } finally {
      submitLock.current = false;
      setSending(false);
      setUploading(undefined);
      setSubmitting(false);
      if (mounted.current && mode === "user") void refreshAccount();
    }
  }
  function selectRun(run: Run) {
    if (selected === run.id) return;
    selectedId.current = run.id;
    setSelected(run.id);
    setEvents([]);
    history.replaceState(
      null,
      "",
      `/chat?${new URLSearchParams({ session: run.session, run: run.id, ...(publicOnly ? { guest: "1" } : {}) })}`,
    );
  }
  return {
    sessions,
    session,
    scope,
    runs,
    selected,
    events,
    current,
    connected,
    question,
    setQuestion: editQuestion,
    files,
    setFiles,
    model,
    busy,
    sending,
    loading,
    uploading,
    submitting,
    revision,
    partialRun,
    deciding,
    decide,
    resumeObservation,
    onStatus,
    send,
    canSend,
    unconfirmed,
    reviewUploads: () => sync(true),
    qaNotice,
    fileLimit,
    chooseModel,
    newSession,
    changeSession,
    readOnly,
    async pickSession(id: string) {
      setLoading(true);
      try {
        await pickSession(id);
      } finally {
        setLoading(false);
      }
    },
    selectRun,
    removeReport,
    pane,
    trackScroll,
    away,
    jump,
    error,
    setError,
  };
}
export type ChatState = ReturnType<typeof useChat>;
