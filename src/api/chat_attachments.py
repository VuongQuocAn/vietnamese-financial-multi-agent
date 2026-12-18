"""Advance chat attachments against the existing durable document jobs."""

import json
import os
from uuid import uuid4

from fastapi import HTTPException

from ..document_processing.note_ocr import substantive
from ..tools.hybrid_retrieval import HybridChunkRetrieval, LocalE5
from .document_store import DocumentError
from .extraction_sessions import read_result
from .report_assets import report_assets


def sync_attachment(store, doc):
    """Refresh active selections only. Historical runs retain their original pins."""
    if "stage" not in doc:
        return
    key = doc["id"]
    if not store.db.execute("SELECT 1 FROM attachments WHERE document=?", (key,)).fetchone():
        # A report opened by immutable attempt URL has its own explicit scope.
        return
    if doc["qa_ready"]:
        idx = doc["_index"]
        attempt = doc["latest_result"]["attempt_id"]
        stage, filing, coverage = "ready", idx["filing"], json.dumps(idx["coverage"])
    else:
        attempt, stage, filing, coverage = None, "waiting", None, None
    store.db.execute(
        "UPDATE attachments SET stage=?,attempt=?,filing=?,coverage=?,error=NULL WHERE document=? AND (stage IS NOT ? OR attempt IS NOT ?)",
        (stage, attempt, filing, coverage, key, stage, attempt),
    )
    store.db.execute(
        "UPDATE report_sessions SET attempt=?,filing=? WHERE document=? AND NOT EXISTS (SELECT 1 FROM pinned_sessions p WHERE p.session=report_sessions.session AND p.document=report_sessions.document) AND attempt IS NOT ?",
        (attempt, filing, key, attempt),
    )


def advance_attachments(demo, documents):
    store = demo.store
    with store.lock:
        rows = store.db.execute("SELECT document,stage FROM attachments").fetchall()
    for entry in rows:
        document = entry["document"]
        try:
            doc = documents.store.load(document)
            if "stage" in doc:
                with store.lock, store.db, documents.store.lock:
                    sync_attachment(store, documents.store.load(document))
                continue
            if entry["stage"] not in ("waiting", "indexing"):
                continue
            if doc["state"] == "ready":
                documents.jobs.submit(document, doc["metadata_revision"], str(uuid4()), "extract")
                continue
            if doc["state"] not in ("partial", "completed") or not doc.get("latest_result"):
                continue
            attempt = doc["latest_result"]["attempt_id"]
            result = read_result(documents.store, document, attempt)
            notes = {
                p["page"]
                for p in result["inventory"]
                if p["statement_type"] == "B09" or p["classification"] == "notes"
            }
            with store.lock, store.db:
                store.db.execute(
                    "UPDATE attachments SET stage='indexing',attempt=? WHERE document=?",
                    (attempt, document),
                )
            resolver = report_assets(documents.store, document, attempt)
            filing = next(iter(resolver.metadata))
            resolver.load(filing)
            root = documents.store.root / "eo" / document / attempt
            index = HybridChunkRetrieval(
                root / "projection", root / "index", LocalE5(os.environ["RAG_MODEL_CACHE"])
            )
            try:
                if not index.rows:
                    raise ValueError("Chỉ mục chưa có chunk.")
                indexed = {row[0] for row in index.rows}
                pages = set()
                with (root / "projection/chunks.jsonl").open(encoding="utf-8") as stream:
                    for line in stream:
                        chunk = json.loads(line)
                        page = chunk["source_page"]
                        if chunk["chunk_id"] in indexed and (
                            page not in notes
                            or any(substantive(member["block"]) for member in chunk["members"])
                        ):
                            pages.add(page)
            finally:
                index.close()
            coverage = dict(
                notes_indexed=sorted(notes.intersection(pages)),
                pages=sorted(pages),
                started_at=result["created_at"],
                notes_inventory=sorted(notes - pages),
                projection_issues=json.loads((root / "note-projection-issues.json").read_bytes())
                if (root / "note-projection-issues.json").exists()
                else {},
            )
            with store.lock, store.db:
                store.db.execute(
                    "UPDATE attachments SET stage='ready',filing=?,coverage=?,error=NULL WHERE document=?",
                    (filing, json.dumps(coverage), document),
                )
                store.db.execute(
                    "UPDATE report_sessions SET attempt=?,filing=? WHERE document=? AND NOT EXISTS (SELECT 1 FROM pinned_sessions p WHERE p.session=report_sessions.session AND p.document=report_sessions.document)",
                    (attempt, filing, document),
                )
        except DocumentError as exc:
            if exc.status in (409, 429):
                continue
            with store.lock, store.db:
                store.db.execute(
                    "UPDATE attachments SET stage='error',error=? WHERE document=?",
                    (exc.message, document),
                )
        except Exception as exc:
            with store.lock, store.db:
                store.db.execute(
                    "UPDATE attachments SET stage='error',error=? WHERE document=?",
                    (f"Không mở được EF-EG/chỉ mục ({type(exc).__name__}).", document),
                )
    with store.lock:
        pending = store.db.execute("SELECT id FROM runs WHERE state='waiting_document'").fetchall()
    for row in pending:
        dispatch_waiting(demo, documents.store, row["id"])


def waiting_scope(store, docs, run):
    """Resolve only the original selection. Never follow a cancelled job or a new upload."""
    selected = {r["document"]: r for r in store.reports(run["session"])}
    pins = []
    reason = None
    partial = False
    for pin in run["reports"] or [run]:
        key = pin["document"]
        current = selected.get(key)
        if current is None:
            return [], "cancelled"
        if pin.get("attempt") and not pin.get("coverage", {}).get("partial"):
            pins.append(pin)
            continue
        doc = docs.load(key)
        job = doc.get("job") or {}
        if (
            doc.get("stage") == "cancelled"
            or job.get("stop_requested") == "cancel"
            or pin.get("processing_attempt")
            not in (None, doc.get("_processing_attempt", job.get("id")))
        ):
            return [], "cancelled"
        if not current.get("attempt") or ("stage" in doc and not doc.get("qa_ready")):
            if doc.get("stage") not in {"queued", "processing", "indexing", "ready"}:
                reason = "documents"
            continue
        # Publishing partial OCR in Documents cannot authorize a paid question in
        # this or another conversation. Require consent on the exact waiting turn.
        if current.get("coverage", {}).get("partial"):
            partial = True
        pins.append(current)
    if len(pins) != len(run["reports"] or [run]):
        return [], reason
    return pins, "partial" if partial else None


def dispatch_waiting(demo, docs, key, *, confirm=False):
    """Claim a waiting turn once under the workspace writer, before any model call."""
    store = demo.store
    with store.lock, store.db, docs.lock:
        run = store.run(key)
        if run["state"] != "waiting_document":
            return
        try:
            pins, reason = waiting_scope(store, docs, run)
        except DocumentError as exc:
            if exc.status != 404:
                raise
            reason = "cancelled"
        if reason == "cancelled":
            store.cancel_waiting(
                key, "Đã hủy câu hỏi do tài liệu đã bị hủy hoặc gỡ khỏi hội thoại."
            )
            return
        if confirm and (not pins or reason != "partial"):
            raise HTTPException(409, "Hãy chờ tất cả tài liệu sẵn sàng trước khi tiếp tục.")
        if not pins or (reason == "partial" and not confirm):
            return
        first = pins[0]
        personal = store.personal
        if personal:
            # The account admits only one QA reservation at a time. Wait locally
            # through settlement instead of polling the remote quota endpoint.
            if personal.active_qa:
                if confirm:
                    raise HTTPException(409, "Hãy chờ câu hỏi đang chạy kết thúc rồi xác nhận lại.")
                return
            try:
                personal.reserve(run)
            except HTTPException as exc:
                store.cancel_waiting(key, exc.detail, cancelled=False)
                return
        store.db.execute(
            "UPDATE runs SET state='queued',document=?,attempt=?,filing=?,reports=? WHERE id=? AND state='waiting_document'",
            (first["document"], first["attempt"], first["filing"], json.dumps(pins), key),
        )
        if personal:
            try:
                personal.save_run(key)
            except Exception:
                # No model has been sent. The same reservation key cannot be reused.
                personal.settle_qa(key, 0, status="cancelled", units=0)
                raise
    demo.pool.submit(demo.execute, store.run(key))
