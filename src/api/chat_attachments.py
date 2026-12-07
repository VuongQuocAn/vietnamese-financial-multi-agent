"""Advance chat attachments against the existing durable document jobs."""

import json
import os
from uuid import uuid4

from ..document_processing.note_ocr import substantive
from ..tools.hybrid_retrieval import HybridChunkRetrieval, LocalE5
from .document_store import DocumentError
from .extraction_sessions import read_result
from .report_assets import report_assets


def advance_attachments(demo, documents):
    store = demo.store
    with store.lock:
        rows = store.db.execute(
            "SELECT document FROM attachments WHERE stage IN ('waiting','indexing')"
        ).fetchall()
    for entry in rows:
        document = entry["document"]
        try:
            doc = documents.store.load(document)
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
            if notes and "notes" not in result:
                documents.jobs.submit(document, doc["metadata_revision"], str(uuid4()), "extract")
                continue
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
                    "UPDATE report_sessions SET attempt=?,filing=? WHERE document=?",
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
    with store.lock, store.db:
        pending = store.db.execute(
            "SELECT r.id,a.attempt,a.filing FROM runs r JOIN attachments a ON r.document=a.document WHERE r.state='waiting_document' AND a.stage='ready'"
        ).fetchall()
        for r in pending:
            store.db.execute(
                "UPDATE runs SET state='queued',attempt=?,filing=? WHERE id=?",
                (r["attempt"], r["filing"], r["id"]),
            )
    for r in pending:
        demo.pool.submit(demo.execute, store.run(r["id"]))
