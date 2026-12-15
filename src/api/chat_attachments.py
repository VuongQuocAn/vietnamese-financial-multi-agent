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
    # Claim once after the index transaction. Only this worker dispatches waiting turns.
    with store.lock, store.db, documents.store.lock:
        personal = getattr(store, "personal", None)
        if personal:
            waiting = store.db.execute(
                "SELECT id,document FROM runs WHERE state='waiting_document'"
            ).fetchall()
            for record in waiting:
                if documents.store.load(record["document"]).get("stage") in {
                    "failed",
                    "partial",
                    "cancelled",
                    "paused",
                }:
                    personal.cancel_waiting(
                        record["id"],
                        "Tài liệu đã dừng xử lý. Hãy kiểm tra tài liệu và gửi lại câu hỏi.",
                    )
        pending = store.db.execute(
            "SELECT r.id,a.attempt,a.filing FROM runs r JOIN attachments a ON r.document=a.document WHERE r.state='waiting_document' AND a.stage='ready'"
        ).fetchall()
        accepted = []
        for r in pending:
            target = store.run(r["id"])["document"]
            current = documents.store.load(target)
            if "stage" in current and (
                not current["qa_ready"] or current["latest_result"]["attempt_id"] != r["attempt"]
            ):
                continue
            if personal:
                try:
                    personal.reserve(store.run(r["id"]))
                except HTTPException as exc:
                    personal.cancel_waiting(r["id"], exc.detail)
                    continue
            accepted.append(r)
            store.db.execute(
                "UPDATE runs SET state='queued',attempt=?,filing=? WHERE id=?",
                (r["attempt"], r["filing"], r["id"]),
            )
    for r in accepted:
        demo.pool.submit(demo.execute, store.run(r["id"]))
