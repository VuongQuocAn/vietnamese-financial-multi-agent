import { useState, useRef, useCallback, useEffect } from "react";
import {
  api,
  type Run,
  type Presentation,
  type Session,
  type FlowEvent,
} from "@/lib/api";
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
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);

  const submitLock = useRef(false);
  const pane = useRef<HTMLDivElement>(null);
  const initialRun = useRef("");
  const follow = useRef(true);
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
  const scope = sessions.find((s) => s.id === session);
  const model = scope?.model || "gpt-4o-mini";
  const current = runs.find((r) => r.id === selected);
  const busy = runs.some((r) =>
    ["waiting_document", "queued", "running"].includes(r.state),
  );
  const pickSession = useCallback(
    async (id: string, target?: string, keepDraft = false) => {
      if (!mounted.current) return;
      const rows = await api<Run[]>(`/sessions/${id}/runs`);
      if (!mounted.current || location.pathname !== "/chat") return;
      const chosen =
        target && rows.some((r) => r.id === target)
          ? target
          : rows.at(-1)?.id || "";
      setSourceFocus(null);
      setConnected(true);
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
    if (follow.current && pane.current)
      pane.current.scrollTop = pane.current.scrollHeight;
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
      const signature = JSON.stringify([
        question,
        model,
        files.map((f) => [f.name, f.size, f.lastModified]),
        scope?.reports?.map((r) => r.document),
      ]);
      const old = JSON.parse(localStorage.getItem(key) || "null");
      const pending =
        old?.signature === signature
          ? old
          : {
              signature,
              client_key: crypto.randomUUID(),
              uploads: files.map(() => crypto.randomUUID()),
            };
      localStorage.setItem(key, JSON.stringify(pending));
      const failures: string[] = [];
      const failedFiles: File[] = [];
      for (const [idx, file] of files.entries()) {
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
      if (files.length) {
        setFiles(failedFiles);
        setSessions(await api<Session[]>("/sessions"));
      }
      if (failures.length) {
        throw Error(failures.join(" / "));
      }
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
      localStorage.removeItem(key);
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
    setSourceFocus(null);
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
    setQuestion,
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
    sourceFocus,
    setSourceFocus,
    pane,
    trackScroll,
    away,
    jump,
    error,
    setError,
    explain,
  };
}
export type ChatState = ReturnType<typeof useChat>;
