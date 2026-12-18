"""Supabase is durable. SQLite, PDF projections and graph caches belong to one worker."""

import hashlib
import io
import os
import shutil
import time
import zipfile
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

from .document_store import restore_partial, safe_path
from .personal_data import PersonalData

ACTIVE = {"queued", "running", "waiting_document"}


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    theme: Literal["light", "dark", "system"] | None = None
    reduced_motion: bool | None = None
    detail: Literal["short", "standard", "detail"] | None = None


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    display_name: str | None = Field(default=None, max_length=120)
    preferences: Settings | None = None


class Rename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    display_name: str = Field(min_length=1, max_length=120)


class Feedback(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    rating: Literal["positive", "negative"]
    category: str | None = Field(default=None, max_length=80)
    comment: str | None = Field(default=None, max_length=1000)


class Workspace:
    def __init__(self, owner, public, seed):
        self.public, self.seed = public, seed
        self.samples = {row["id"] for row in seed.sessions()}
        self.data = PersonalData(owner)
        self.enabled = self.data.enabled
        self.budget = self.data.budget
        self.qa_cap = Decimal(os.getenv("FINTRACE_QA_USD", "0.05"))
        self.updated = {}
        self.loaded = set()
        self.pending = {}
        self.active_qa = None
        self.feedback = {}
        self.snapshots = {}

    def busy(self):
        with self.store.lock, self.docs.lock:
            return bool(
                self.jobs.active
                or self.jobs.queue
                or self.store.db.execute(
                    "SELECT 1 FROM runs WHERE state IN ('queued','running')"
                ).fetchone()
            )

    def restore_documents(self, docs):
        self.docs = docs
        docs.public_store, docs.personal = self.public, self
        self.data.recover()
        for row in self.data.rows("documents"):
            key = row["id"]
            doc = row["payload"]
            if doc.get("_deleting"):
                self.data.remove([p for p in (row["storage_path"], row["snapshot_path"]) if p])
                self.data.delete("documents", id=key)
                continue
            if doc["id"] != key or key in self.public.public_ids:
                raise HTTPException(409, "Định danh tài liệu không khớp.")
            base = docs.directory(key)
            base.mkdir()
            snapshot = self.snapshots[key] = row["snapshot_path"]
            if snapshot:
                with zipfile.ZipFile(io.BytesIO(self.data.download(snapshot))) as archive:
                    for item in archive.infolist():
                        category, ident, suffix = item.filename.split("/", 2)
                        if (
                            category not in {"documents", "eo"}
                            or ident != key
                            or "\\" in suffix
                            or ".." in suffix.split("/")
                        ):
                            raise HTTPException(409, "Snapshot không khớp tài liệu.")
                        target = safe_path(docs.root / category / key, suffix)
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with target.open("xb") as f:
                            f.write(archive.read(item))
            doc["display_name"] = row["display_name"]
            if doc.get("stage") in {"processing", "queued", "indexing"}:
                stage = "cancelled" if doc["job"].get("stop_requested") == "cancel" else "paused"
                doc.update(stage=stage, state="interrupted", qa_ready=False)
                doc["job"].update(state="interrupted")
                restore_partial(doc)
                for page in doc.get("pages", []):
                    if page.get("sending"):
                        page.update(state="uncertain", error="interrupted_request")
            docs.save(doc)

    def restore_pdf(self, doc, target):
        with self.docs.lock:
            self.check_document(doc["id"])
            if target.is_file():
                return
            data = self.data.download(f"{doc['id']}/original.pdf")
            if "sha256:" + hashlib.sha256(data).hexdigest() != doc["content_id"]:
                raise HTTPException(409, "Nội dung PDF không khớp bản đã lưu.")
            pending = target.with_suffix(".tmp")
            pending.write_bytes(data)
            pending.replace(target)

    def upload(self, doc):
        key = doc["id"]
        path = f"{key}/original.pdf"
        try:
            self.data.upload(path, self.docs.file(key).read_bytes(), "application/pdf")
            self.snapshot(key, metadata_only=True)
        except Exception:
            shutil.rmtree(self.docs.directory(key))
            self.data.remove([path])
            raise

    def snapshot(self, identifier, metadata_only=False):
        with self.docs.lock:
            self.check_document(identifier)
            doc = self.docs.load(identifier)
            old = new = self.snapshots.get(identifier)
            if not metadata_only:
                buffer = io.BytesIO()
                with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as out:
                    for sub in ["documents", "eo"]:
                        for file in (self.docs.root / sub / identifier).rglob("*"):
                            if (
                                file.name.startswith(".snapshot-")
                                or not file.is_file()
                                or file.name in {"original.pdf", "document.json"}
                                or file.name.endswith(
                                    (
                                        ".raw.json",
                                        ".previous.json",
                                        ".invalid",
                                        ".tmp",
                                        "-wal",
                                        "-shm",
                                    )
                                )
                            ):
                                continue
                            out.write(file, file.relative_to(self.docs.root).as_posix())
                new = f"{identifier}/{uuid4()}/snapshot.zip"
                self.data.upload(new, buffer.getvalue(), "application/zip")
            self.data.save(
                "documents",
                dict(
                    id=identifier,
                    display_name=doc.get("display_name") or doc["filename"],
                    storage_path=f"{identifier}/original.pdf",
                    snapshot_path=new,
                    payload=doc,
                ),
            )
            self.snapshots[identifier] = new
            if old and new != old:
                self.data.remove([old])

    def check_document(self, key):
        if key in self.public.public_ids:
            raise HTTPException(403, "Báo cáo mẫu chỉ cho phép đọc.")
        self.docs.load(key)

    def restore_sessions(self, store):
        self.store = store
        with self.seed.lock:
            self.seed.db.backup(store.db)
        with store.lock, store.db:
            for row in self.data.rows("conversations"):
                key, payload = row["id"], row["payload"]
                self.updated[key] = payload["updated"]
                if payload.get("waiting_run"):
                    self.pending[key] = payload["waiting_run"]
                store.db.execute(
                    "UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='events'",
                    (payload.get("last_seq", 0),),
                )
                store.db.execute(
                    "INSERT INTO sessions VALUES(?,?,?,?)",
                    (key, row["title"], payload["created"], payload["model"]),
                )
                for pin in payload["reports"]:
                    target = pin["document"]
                    if target not in self.snapshots and target not in self.public.public_ids:
                        continue
                    store.attach(key, target)
                    if pin.get("pinned"):
                        store.db.execute("INSERT INTO pinned_sessions VALUES(?,?)", (key, target))
                        store.db.execute(
                            "UPDATE report_sessions SET attempt=?,filing=? WHERE session=? AND document=?",
                            (pin["attempt"], pin["filing"], key, target),
                        )
                for upload in payload.get("uploads", []):
                    if upload["document"] in self.snapshots:
                        store.db.execute(
                            "INSERT INTO chat_uploads VALUES(?,?,?,?,?)",
                            (
                                key,
                                upload["client_key"],
                                upload["document"],
                                upload["question"],
                                upload["model"],
                            ),
                        )
            for key in self.snapshots:
                from .chat_attachments import sync_attachment

                store.db.execute(
                    "INSERT OR IGNORE INTO attachments(document,stage) VALUES(?,'waiting')", (key,)
                )
                sync_attachment(store, self.docs.load(key))
        store.personal = self
        # Restore only explicitly pending conversations. Old interrupted and already
        # admitted QA are never resumed on login, even after an ambiguous billing outcome.
        for key in self.pending:
            self.load_history(key)

    def load_history(self, key):
        store = self.store
        with store.lock, store.db:
            if key in self.loaded or key in self.samples:
                return
            if key not in self.updated:
                raise HTTPException(404, "Không có hội thoại này.")
            for row in self.data.rows("messages", conversation_id=key):
                message = row["payload"]
                run = message["run"]
                waiting = run["state"] == "waiting_document" and self.pending.get(key) == row["id"]
                if run["state"] in ACTIVE and not waiting:
                    run["state"] = "interrupted"
                store.db.execute(
                    """INSERT INTO runs(id,session,client_key,question,resolved,state,created,result,presentation,reports,model,document,attempt,filing)
                    VALUES(:id,:session,:client_key,:question,:resolved,:state,:created,:result,:presentation,:reports,:model,:document,:attempt,:filing)""",
                    dict(run, id=row["id"], session=key),
                )
                for event in message["events"]:
                    store.db.execute(
                        "INSERT INTO events(seq,run,payload) VALUES(?,?,?)",
                        (event["seq"], row["id"], event["payload"]),
                    )
            for row in self.data.rows("feedback"):
                self.feedback[row["message_id"]] = {k: row[k] for k in Feedback.model_fields}
            self.loaded.add(key)

    def load_run(self, key):
        with self.store.lock:
            if self.store.db.execute("SELECT 1 FROM runs WHERE id=?", (key,)).fetchone():
                return
            rows = self.data.rows("messages", id=key, select="conversation_id")
            if not rows:
                raise HTTPException(404, "Không có lượt hỏi này.")
            self.load_history(rows[0]["conversation_id"])

    def protect(self, key):
        if key in self.samples:
            raise HTTPException(403, "Hội thoại mẫu chỉ cho phép đọc.")

    def save_session(self, key):
        self.protect(key)
        db = self.store.db
        with self.store.lock:
            row = db.execute("SELECT * FROM sessions WHERE id=?", (key,)).fetchone()
            if not row:
                raise HTTPException(404, "Không có phiên này.")
            pinned = {
                r[0]
                for r in db.execute("SELECT document FROM pinned_sessions WHERE session=?", (key,))
            }
            reports = [dict(r, pinned=r["document"] in pinned) for r in self.store.reports(key)]
            uploads = [
                dict(r) for r in db.execute("SELECT * FROM chat_uploads WHERE session=?", (key,))
            ]
            pending = db.execute(
                "SELECT id FROM runs WHERE session=? AND state='waiting_document'", (key,)
            ).fetchone()
            updated = time.time()
            self.data.save(
                "conversations",
                dict(
                    id=key,
                    title=row["title"],
                    payload=dict(
                        created=row["created"],
                        model=row["model"],
                        updated=updated,
                        waiting_run=pending["id"] if pending else None,
                        last_seq=db.execute("SELECT COALESCE(MAX(seq),0) FROM events").fetchone()[
                            0
                        ],
                        reports=reports,
                        uploads=uploads,
                    ),
                ),
            )
            self.updated[key] = updated
            self.loaded.add(key)

    def save_run(self, key):
        db = self.store.db
        with self.store.lock:
            run = dict(db.execute("SELECT * FROM runs WHERE id=?", (key,)).fetchone())
            self.save_session(run["session"])
            events = [
                dict(r)
                for r in db.execute(
                    "SELECT seq,payload FROM events WHERE run=? ORDER BY seq", (key,)
                )
            ]
            self.data.save(
                "messages",
                dict(id=key, conversation_id=run["session"], payload=dict(run=run, events=events)),
            )

    def reserve(self, run):
        self.protect(run["session"])
        if not self.enabled or run["model"] not in {"gpt-4o-mini", "gpt-6-luna"}:
            raise HTTPException(403, "Tác vụ AI trả phí này đang tắt.")
        if not self.data.reserve(
            run["id"],
            "qa",
            1,
            self.qa_cap,
            budget=self.budget,
        ):
            raise HTTPException(409, "Lượt hỏi đã được tiếp nhận.")
        self.active_qa = run["id"]

    def settle_qa(self, key, amount, **fields):
        try:
            self.data.settle(key, amount, **fields)
        finally:
            if self.active_qa == key:
                self.active_qa = None

    def finish(self, key, budget):
        run = self.store.run(key)
        tokens = sum(
            (call.get("usage") or {}).get("total_tokens", 0) or 0
            for call in (run["result"] or {}).get("api", [])
        )
        try:
            self.save_run(key)
        finally:
            self.settle_qa(
                key,
                budget.total if budget else None,
                status="unknown"
                if not budget or budget.unknown_usage_bound
                else "completed"
                if run["state"] == "done"
                else "failed",
                tokens=tokens,
            )
            folder = self.store.root / "runs" / key
            if folder.is_dir():
                shutil.rmtree(folder)

    def decorate(self, run):
        return dict(
            run,
            scope="public" if run["session"] in self.samples else "personal",
            feedback=self.feedback.get(run["id"]),
            deleted_documents=[
                r["document"]
                for r in run["reports"]
                if r["document"] not in self.snapshots
                and r["document"] not in self.public.public_ids
            ],
        )

    def routes(self, app, documents, report_directory):
        @app.get("/api/account")
        def account():
            rows = self.data.rows("profiles")
            profile = (
                rows[0]
                if rows
                else self.data.save("profiles", {"display_name": "", "preferences": {}})
            )
            usage = self.data.usage()
            access = self.data.access()
            access["jobs_enabled"] = self.data.jobs_enabled
            active = self.enabled and bool(app.state.demo.settings.api_key)
            for kind in ("qa", "ocr"):
                access[kind + "_enabled"] &= active
                if not access[kind]:
                    access[kind + "_limit"] = 0
            if not access["ocr"]:
                access["document_limit"] = 0
            with self.docs.lock:
                sizes = [self.docs.load(key)["size_bytes"] for key in self.docs.identifiers()]
            return dict(
                display_name=profile["display_name"],
                preferences=profile["preferences"],
                access=access,
                usage=dict(
                    qa_limit=access["qa_limit"],
                    ocr_limit=access["ocr_limit"],
                    documents=len(sizes),
                    document_limit=access["document_limit"],
                    storage_bytes=sum(sizes),
                    ai_enabled=access["qa_enabled"] or access["ocr_enabled"],
                    **{
                        key: usage[key]
                        for key in ("qa_used", "qa_reset_at", "ocr_used", "ocr_reset_at")
                    },
                ),
            )

        @app.patch("/api/account")
        def update_profile(payload: Profile):
            with self.store.lock:
                old = self.data.rows("profiles")
                profile = old[0] if old else {"display_name": "", "preferences": {}}
                if payload.display_name is not None:
                    profile["display_name"] = payload.display_name
                if payload.preferences:
                    profile["preferences"].update(payload.preferences.model_dump(exclude_none=True))
                self.data.save("profiles", profile)
            return account()

        @app.put("/api/runs/{run}/feedback")
        def feedback(run: UUID, payload: Feedback):
            key = str(run)
            with self.store.lock:
                record = self.store.run(key)
                self.protect(record["session"])
                if record["state"] != "done":
                    raise HTTPException(409, "Chỉ đánh giá câu trả lời đã hoàn tất.")
                fields = payload.model_dump()
                self.data.save("feedback", dict(message_id=key, handled=False, **fields))
                self.feedback[key] = fields
                return fields

        @app.delete("/api/sessions/{session}", status_code=204)
        def delete_session(session: UUID):
            key = str(session)
            self.protect(key)
            db = self.store.db
            with self.store.lock, db:
                runs = self.store.runs(key)
                if any(r["state"] in {"queued", "running"} for r in runs):
                    raise HTTPException(409, "Hãy đợi lượt hỏi kết thúc trước khi xóa.")
                self.data.delete("conversations", id=key)
                for run in runs:
                    db.execute("DELETE FROM events WHERE run=?", (run["id"],))
                    self.feedback.pop(run["id"], None)
                for table in ("runs", "report_sessions", "pinned_sessions", "chat_uploads"):
                    db.execute(f"DELETE FROM {table} WHERE session=?", (key,))
                db.execute("DELETE FROM sessions WHERE id=?", (key,))
                self.updated.pop(key, None)
                self.loaded.discard(key)
            return Response(status_code=204)

        @app.patch("/api/documents/{identifier}")
        def rename_document(identifier: UUID, payload: Rename):
            key = str(identifier)
            with self.docs.lock:
                self.check_document(key)
                doc = self.docs.load(key)
                doc["display_name"] = payload.display_name
                self.docs.save(doc)
                self.snapshot(key, metadata_only=True)
                return self.docs.public(doc)

        @app.delete("/api/documents/{identifier}", status_code=204)
        def delete_document(identifier: UUID):
            from .extraction_sessions import _saved_page_index

            key = str(identifier)
            db = self.store.db
            index = app.state.cloud
            with index.catalog_lock, self.store.lock, db, self.docs.lock:
                self.check_document(key)
                jobs = documents.state.jobs
                if (
                    key == jobs.active
                    or key in jobs.queue
                    or db.execute(
                        "SELECT 1 FROM runs WHERE state IN ('queued','running') AND (document=? OR instr(reports,?))",
                        (key, key),
                    ).fetchone()
                ):
                    raise HTTPException(
                        409, "Hãy dừng xử lý hoặc chờ lượt hỏi hoàn tất trước khi xóa."
                    )
                paths = [f"{key}/original.pdf"]
                if self.snapshots.get(key):
                    paths.append(self.snapshots[key])
                for item in db.execute(
                    "SELECT id FROM runs WHERE state='waiting_document' AND (document=? OR instr(reports,?))",
                    (key, key),
                ).fetchall():
                    self.store.cancel_waiting(item["id"], "Tài liệu nguồn đã bị xóa.")
                doc = self.docs.load(key)
                # Persist intent first. On restart finish both deletions before hydrating any bytes.
                self.data.save(
                    "documents",
                    dict(
                        id=key,
                        display_name=doc["filename"],
                        storage_path=paths[0],
                        snapshot_path=self.snapshots.get(key),
                        payload={"_deleting": True},
                    ),
                )
                self.data.remove(paths)
                self.data.delete("documents", id=key)
                self.snapshots.pop(key, None)
                for table in ("report_sessions", "pinned_sessions", "attachments", "chat_uploads"):
                    db.execute(f"DELETE FROM {table} WHERE document=?", (key,))
                report_directory.cache_clear()
                _saved_page_index.cache_clear()
                with index.lock, index.db:
                    for rev, row in list(index.summaries.items()):
                        if row["pin"].get("document") == key:
                            del index.summaries[rev]
                            index.db.execute("DELETE FROM hits WHERE revision=?", (rev,))
                    index.cache.clear()
                for folder in [self.docs.directory(key), safe_path(self.docs.root, "eo", key)]:
                    if folder.exists():
                        shutil.rmtree(folder)
            return Response(status_code=204)
