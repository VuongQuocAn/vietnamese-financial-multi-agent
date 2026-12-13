import { useState, useRef, useCallback, useEffect } from "react";
import { api, type Run, type Session, type FlowEvent } from "@/lib/api";
import { turnSignature } from "@/lib/documents";
import { appendEvent } from "@/lib/agent-state";
import { prompts, demoQuestion } from "@/lib/brand";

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
  const [sessions, setSessions] = useState<Session[]>([]);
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
  const [uploading, setUploading] = useState(false);

  const submitLock = useRef(false);
  const uploadKeys = useRef(new WeakMap<File, string>());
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
  function jump() {
    follow.current = true;
    if (pane.current) pane.current.scrollTo({ top: pane.current.scrollHeight });
    setAway(false);
  }
  function editQuestion(value: string) {
    const key = "eo-draft-" + activeSession.current;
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
  const pickSession = useCallback(
    async (id: string, target?: string, keepDraft = false) => {
      if (!mounted.current) return;
      const order = ++requested.current;
      const rows = await api<Run[]>(`/sessions/${id}/runs`);
      if (
        order !== requested.current ||
        !mounted.current ||
        location.pathname !== "/chat"
      )
        return;
      const chosen =
        target && rows.some((r) => r.id === target)
          ? target
          : rows.at(-1)?.id || "";
      setConnected(true);
      if (id !== activeSession.current) {
        follow.current = true;
        if (keepDraft) {
          const draft = sessionStorage.getItem("eo-draft-");
          if (draft) sessionStorage.setItem("eo-draft-" + id, draft);
          sessionStorage.removeItem("eo-draft-");
        } else {
          setFiles([]);
          const key = "eo-pending-" + id;
          const pending = JSON.parse(sessionStorage.getItem(key) || "null");
          const draftKey = "eo-draft-" + id;
          const draft = sessionStorage.getItem(draftKey) || "";
          const sent =
            pending && rows.find((r) => r.client_key === pending.client_key);
          if (sent) {
            sessionStorage.removeItem(key);
            if (sent.question === draft) sessionStorage.removeItem(draftKey);
          }
          setQuestion(sessionStorage.getItem(draftKey) || "");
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
        ...(chosen ? { run: chosen } : {}),
      });
      history.replaceState(null, "", `/chat?${params}`);
      localStorage.setItem("eo-session", id);
    },
    [],
  );
  useEffect(() => {
    let alive = true;
    mounted.current = true;
    api<Session[]>("/sessions")
      .then(async (rows) => {
        if (!alive) return;

        setSessions(rows);
        const params = new URLSearchParams(location.search);
        const example = params.get("example");
        if (example === "3") {
          setQuestion(demoQuestion);
          return;
        }
        if (example !== null && prompts[Number(example)]) {
          setQuestion(prompts[Number(example)][1]);
          return;
        }
        const id = params.get("session") || localStorage.getItem("eo-session");
        const found = rows.find((s) => s.id === id);
        if (found) {
          const target = params.get("run") || undefined;
          if (target) initialRun.current = target;
          await pickSession(found.id, target);
        } else {
          setQuestion(sessionStorage.getItem("eo-draft-") || "");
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
  }, [pickSession]);
  useEffect(() => {
    if (!selected) return;
    const source = new EventSource(`/api/runs/${selected}/events`);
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
  }, [selected]);
  const backgroundRun = runs.find(
    (r) =>
      r.id !== selected &&
      ["waiting_document", "queued", "running"].includes(r.state),
  )?.id;
  useEffect(() => {
    if (!backgroundRun) return;
    let live = true;
    const source = new EventSource(`/api/runs/${backgroundRun}/events`);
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
  }, [backgroundRun]);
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
  async function removeReport(id: string) {
    try {
      await api("/sessions/" + session + "/documents/" + id, {
        method: "DELETE",
      });
      setSessions(await api<Session[]>("/sessions"));
    } catch (e) {
      setError((e as Error).message);
    }
  }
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
    if (
      loading ||
      (!question.trim() && !files.length) ||
      busy ||
      sending ||
      submitLock.current
    )
      return;
    submitLock.current = true;
    setSending(true);
    setError("");
    try {
      const id = await ensureSession();
      const key = "eo-pending-" + id;
      let reports = scope?.reports ?? [];
      const added = new Set<string>();
      const failures: string[] = [];
      const failedFiles: File[] = [];
      for (const [idx, file] of files.entries()) {
        try {
          setUploading(true);
          const uploadKey = uploadKeys.current.get(file) || crypto.randomUUID();
          uploadKeys.current.set(file, uploadKey);
          const data = new FormData();
          data.append("file", file);
          data.append(
            "turn",
            JSON.stringify({
              session: id,
              question: "",
              model,
              client_key: uploadKey,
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
          added.add(uploaded.id);
        } catch (e) {
          failedFiles.push(file);
          failures.push("Tệp " + (idx + 1) + " · " + (e as Error).message);
        }
      }
      if (files.length) {
        const latest = await api<Session[]>("/sessions");
        reports = latest.find((row) => row.id === id)?.reports ?? [];
        setSessions(latest);
        if (
          [...added].some((doc) => !reports.some((r) => r.document === doc))
        ) {
          throw Error(
            "Tệp chưa được đính kèm vào hội thoại. Hãy kiểm tra lại tài liệu.",
          );
        }
        setFiles(failedFiles);
      }
      if (failures.length) {
        throw Error(failures.join(" / "));
      }
      let run: Run | undefined;
      if (question.trim()) {
        // The idempotency key follows the actual attached documents, even
        // when the POST response was lost and the local file queue is empty.
        const signature = turnSignature(
          question,
          model,
          reports.map((r) => r.document),
        );
        const old = JSON.parse(sessionStorage.getItem(key) || "null");
        const pending =
          old?.signature === signature
            ? old
            : { signature, client_key: crypto.randomUUID() };
        sessionStorage.setItem(key, JSON.stringify(pending));
        run = await api<Run>("/sessions/" + id + "/runs", {
          method: "POST",
          body: JSON.stringify({
            question,
            client_key: pending.client_key,
            model,
          }),
        });
        sessionStorage.removeItem(key);
      }
      sessionStorage.removeItem("eo-draft-" + id);
      setQuestion("");
      setFiles([]);
      follow.current = true;
      setAway(false);
      await pickSession(id, run?.id);
      setSessions(await api<Session[]>("/sessions"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitLock.current = false;
      setSending(false);
      setUploading(false);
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
      `/chat?${new URLSearchParams({ session: run.session, run: run.id })}`,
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
    send,
    chooseModel,
    newSession,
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
