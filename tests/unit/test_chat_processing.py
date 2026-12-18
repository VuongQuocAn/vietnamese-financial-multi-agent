"""Real upload / SQLite / SSE routes with in-memory cloud storage and no model calls."""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pypdfium2 as pdfium
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from vietnamese_financial_multi_agent.api import main
from vietnamese_financial_multi_agent.api.chat_attachments import advance_attachments
from vietnamese_financial_multi_agent.api.document_jobs import DocumentJobs
from vietnamese_financial_multi_agent.api.document_store import DocumentStore
from vietnamese_financial_multi_agent.api.personal_workspace import Workspace
from vietnamese_financial_multi_agent.web_demo import Store, _workspace_app


@pytest.fixture
def account(tmp_path, monkeypatch):
    backend = Mock(enabled=True)
    backend.access.return_value = dict(
        ocr_enabled=True, qa_enabled=True, document_limit=20, pdf_mb=20
    )
    tables = {k: {} for k in ("messages", "documents", "conversations", "feedback")}
    backend.rows.side_effect = lambda table, **filters: [
        deepcopy(row)
        for row in tables[table].values()
        if all(row[k] == v for k, v in filters.items())
    ]
    backend.save.side_effect = lambda table, row: tables[table].update({row["id"]: deepcopy(row)})
    monkeypatch.setattr(
        "vietnamese_financial_multi_agent.api.personal_workspace.PersonalData",
        lambda _: backend,
    )
    seed = Store(tmp_path / "public")
    stores = [seed]
    owner = str(uuid4())

    def boot():
        root = tmp_path / str(uuid4())
        user = Workspace(owner, SimpleNamespace(public_ids=set()), seed)
        docs = DocumentStore(root / "documents-store")
        store = Store(root)
        stores.append(store)
        user.restore_documents(docs)
        user.restore_sessions(store)
        store.documents = docs
        app = _workspace_app(tmp_path, root, None, "0", personal=user)
        demo = app.state.demo = Mock(store=store)
        state = app.routes[-1].app.state
        state.store = docs
        state.jobs = Mock()

        def stage(key, stage, *, partial=False):
            doc = docs.load(key)
            attempt = doc["_processing_attempt"]
            job = dict(id=attempt, phase="extraction", revision=1)
            doc.update(stage=stage, job=job, qa_ready=stage == "ready")
            doc["_attempts"][attempt] = {"job": job}
            if stage == "ready":
                doc.update(
                    latest_result={"attempt_id": attempt},
                    _index={
                        "filing": "F" + key,
                        "coverage": {},
                        "counts": {"nodes": 10, "chunks": 3},
                    },
                )
                if partial:
                    doc["_attempts"][attempt]["coverage"] = dict(partial=True, missing_pages=[2])
            docs.save(doc)
            user.snapshot(key, metadata_only=True)

        state.jobs.submit.side_effect = lambda key, *_: stage(key, "processing")
        client = TestClient(app)

        def upload(session, pages, question="", prior=None):
            pdf = pdfium.PdfDocument.new()
            for _ in range(pages):
                pdf.new_page(320, 480).close()
            path = root / "sample.pdf"
            pdf.save(path)
            pdf.close()
            turn = dict(
                session=session,
                model="gpt-6-luna",
                question=question,
                client_key=str(uuid4()),
                documents=prior,
            )
            payload = dict(
                files={"file": ("sample.pdf", path.read_bytes(), "application/pdf")},
                data={"turn": json.dumps(turn)},
            )
            response = client.post("/api/documents", **payload)
            assert response.status_code == 201, response.text
            return response.json(), payload

        return SimpleNamespace(
            client=client,
            state=state,
            demo=demo,
            store=store,
            docs=docs,
            backend=backend,
            upload=upload,
            stage=stage,
            tick=lambda: advance_attachments(demo, state),
        )

    yield boot
    for store in stores:
        store.db.close()


def test_upload_scope_refresh_resume_and_single_dispatch(account):
    app = account()
    sid = app.store.create_session()["id"]
    first, _ = app.upload(sid, 1)
    assert "run" not in first and not app.store.runs(sid)
    second, form = app.upload(sid, 2, "So sánh hai báo cáo", [first["id"]])
    key = second["run"]["id"]
    assert app.client.post("/api/documents", **form).json()["run"]["id"] == key
    app.stage(first["id"], "ready")
    app.stage(second["id"], "needs_confirmation")
    app.upload(sid, 3)  # changing the conversation selection cannot expand this question
    other = app.store.create_session()["id"]
    app.tick()
    assert not app.store.runs(other) and app.store.run(key)["state"] == "waiting_document"
    app.backend.reserve.assert_not_called()
    app = account()
    assert app.store.run(key)["state"] == "waiting_document"
    path = f"/api/runs/{key}/events"
    assert "event: waiting" in app.client.get(path).text
    app.stage(second["id"], "paused")
    app.tick()
    assert not app.backend.reserve.called
    app.stage(second["id"], "ready")
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda _: app.tick(), range(2)))
    app.demo.pool.submit.assert_called_once()
    run = app.demo.pool.submit.call_args.args[1]
    assert run["id"] == key and run["state"] == "queued"
    assert [r["document"] for r in run["reports"]] == [first["id"], second["id"]]
    assert all(r["attempt"] and r["filing"] for r in run["reports"])
    assert app.backend.reserve.call_count == 1
    app = account()
    assert app.client.post("/api/documents", **form).json()["run"]["id"] == key
    assert app.store.runs(sid)[0]["state"] == "interrupted"
    app.tick()
    app.demo.pool.submit.assert_not_called()
    assert app.backend.reserve.call_count == 1


@pytest.mark.parametrize("outcome", ["cancel", "revoked", "budget", "document_cancel", "unknown"])
def test_no_dispatch_after_cancellation_or_denial(account, outcome):
    app = account()
    sid = app.store.create_session()["id"]
    doc, _ = app.upload(sid, 1, "Câu hỏi chờ xử lý")
    run = doc["run"]["id"]
    if outcome == "cancel":
        assert app.client.post(f"/api/runs/{run}/cancel").json()["result"]["cancelled"]
    elif outcome == "document_cancel":
        state = app.docs.load(doc["id"])
        state.update(stage="paused", pages=[dict(pdf_page=1, state="pending")])
        app.docs.save(state)
        worker = app.state.jobs = DocumentJobs(app.docs, workers=1)
        try:
            cancelled = app.client.post("/api/documents/" + doc["id"] + "/processing/cancel")
            assert cancelled.json()["stage"] == "cancelled"
        finally:
            worker.close()
        # Simulate immediate reprocessing before the attachment monitor sees the cancel.
    elif outcome == "unknown":
        app.backend.reserve.return_value = False
    else:
        app.backend.reserve.side_effect = HTTPException(
            429 if outcome == "budget" else 403, outcome
        )
    app.stage(doc["id"], "ready")
    app.tick()
    assert app.store.run(run)["state"] == "technical_failure"
    app.demo.pool.submit.assert_not_called()
    assert app.backend.reserve.call_count == int(outcome not in {"cancel", "document_cancel"})
    restored = account()
    restored.store.personal.load_history(sid)
    restored.tick()
    assert restored.store.run(run)["state"] == "technical_failure"
    restored.demo.pool.submit.assert_not_called()


def test_reattached_partial_requires_explicit_choice_and_stream_is_read_only(account):
    app = account()
    sid = app.store.create_session()["id"]
    doc, _ = app.upload(sid, 2)
    key = doc["id"]
    app.stage(key, "ready", partial=True)
    app.tick()
    sessions = app.client.get("/api/sessions").json()
    assert sessions[0]["reports"][0]["qa_ready"]
    for _ in range(2):
        stream = app.client.get(f"/api/documents/{key}/events")
        assert stream.text.count("event: finished") == 1
        assert "_processing_attempt" not in stream.text
        assert json.loads(stream.text.splitlines()[0][6:])["job"]["counts"]["chunks"] == 3
    run, _ = app.store.enqueue(sid, str(uuid4()), "Câu hỏi", documents=[key])
    app.tick()
    assert not app.backend.reserve.called
    path = f"/api/runs/{run['id']}"
    assert '"reason": "partial"' in app.client.get(path + "/events").text
    for _ in range(2):
        assert app.client.post(path + "/continue").json()["state"] == "queued"
    app.demo.pool.submit.assert_called_once()
    assert app.store.run(run["id"])["reports"][0]["coverage"]["partial"]


def test_processing_stream_rotates_then_delivers_fast_phases(account, monkeypatch):
    app = account()
    sid = app.store.create_session()["id"]
    doc, _ = app.upload(sid, 1)
    key = doc["id"]
    path = f"/api/documents/{key}/events"
    # Simulate a long-running document across an ingress-safe reconnect.
    clock = iter([0, 181])
    with monkeypatch.context() as patch:
        patch.setattr(main, "time", SimpleNamespace(time=time.time, monotonic=lambda: next(clock)))
        stream = app.client.get(path)
        assert "retry: 1200" in stream.text and "event: finished" not in stream.text
    worker = DocumentJobs.__new__(DocumentJobs)
    worker.store = app.docs
    with ThreadPoolExecutor(1) as pool:
        future = pool.submit(app.client.get, path, headers={"Last-Event-ID": "100"})
        deadline = time.monotonic() + 3
        while key not in app.docs.phase_listeners and time.monotonic() < deadline:
            time.sleep(0.01)
        row = app.docs.load(key)
        row["pages"] = [dict(pdf_page=1, state="completed")]
        phases = ["validation", "graph", "retrieval"]
        with app.docs.lock:
            for phase in phases:
                worker._state(row, "indexing", phase)
            worker._state(row, "paused")
        replay = future.result(timeout=4)
    assert "event: finished" in replay.text
    updates = [
        json.loads(line[6:])
        for line in replay.text.splitlines()
        if line.startswith("data: {") and line != "data: {}"
    ]
    assert [d["job"]["phase"] for d in updates[1:-1]] == phases
    assert updates[-1]["stage"] == "paused" and not app.docs.phase_listeners
    app.backend.reserve.assert_not_called()


def test_native_upload_confirm_cache_and_publish_before_dispatch(account, monkeypatch, tmp_path):
    from vietnamese_financial_multi_agent.api import report_assets

    from .test_document_index import Encoder
    from .test_document_jobs import wait_for
    from .test_native_pdf import sample_pdf

    monkeypatch.setattr(report_assets, "LocalE5", Encoder)
    monkeypatch.setenv("RAG_MODEL_CACHE", str(tmp_path))
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    app = account()
    sid = app.store.create_session()["id"]
    source = "BT /F1 12 Tf 50 670 Td (Financial statement in VND) Tj ET\n"
    for i, row in enumerate(
        [("Account", "2025", "2024"), ("Cash", "12.000", "11.000"), ("Debt", "-", "0")]
    ):
        for x, label in zip((50, 260, 380), row, strict=True):
            source += f"BT /F1 12 Tf {x} {600 - i * 20} Td ({label}) Tj ET\n"
    pdf = sample_pdf(tmp_path, source)
    worker = app.state.jobs = DocumentJobs(app.docs, workers=1)
    worker.api.read = Mock(side_effect=AssertionError("Native PDF must not call Vision"))
    try:
        response = app.client.post(
            "/api/documents",
            files={"file": ("sample.pdf", pdf.read_bytes(), "application/pdf")},
            data={
                "turn": json.dumps(
                    dict(
                        session=sid,
                        question="Cash 2025?",
                        model="gpt-6-luna",
                        client_key=str(uuid4()),
                    )
                )
            },
        )
        assert response.status_code == 201, response.text
        key, run = response.json()["id"], response.json()["run"]["id"]
        before = wait_for(app.docs, key, "needs_confirmation")
        assert before["pages"][0]["method"] == "native"
        app.tick()
        assert app.store.run(run)["state"] == "waiting_document"
        metadata = dict(before["metadata"]["values"], company_name="Sample", reporting_year=2025)
        confirm = app.client.patch(
            f"/api/documents/{key}/metadata",
            json=dict(
                metadata_revision=before["metadata_revision"], confirmed=True, values=metadata
            ),
        )
        assert confirm.status_code == 200, confirm.text
        ready = wait_for(app.docs, key, "ready")
        assert ready["pages"][0]["state"] == "cached"
        assert ready["_processing_attempt"] == before["job"]["id"] != ready["job"]["id"]
        assert {"validation", "graph", "retrieval"} <= ready["job"]["phase_times"].keys()
        assert app.docs.public(ready)["job"]["counts"]["nodes"] > 0
        app.tick()
        assert app.store.run(run)["attempt"] == ready["latest_result"]["attempt_id"]
        app.demo.pool.submit.assert_called_once()
        worker.api.read.assert_not_called()
        assert app.backend.reserve.call_count == 1 and app.backend.reserve.call_args.args[1] == "qa"
    finally:
        worker.close()


def test_shared_document_waits_for_account_and_requires_consent_per_turn(account):
    app = account()
    first = app.store.create_session()["id"]
    second = app.store.create_session()["id"]
    doc, _ = app.upload(first, 2, "Câu thứ nhất")
    key = doc["id"]
    other, _ = app.store.enqueue(second, str(uuid4()), "Câu thứ hai", document=key)
    app.stage(key, "ready", partial=True)
    partial = app.docs.load(key)
    partial["_attempts"][partial["job"]["id"]]["job"]["cache_only"] = True
    app.docs.save(partial)
    app.tick()
    app.backend.reserve.assert_not_called()
    path = "/api/runs/" + doc["run"]["id"] + "/continue"
    assert app.client.post(path).json()["state"] == "queued"
    app.tick()
    assert app.store.run(other["id"])["state"] == "waiting_document"
    assert app.client.post("/api/runs/" + other["id"] + "/continue").status_code == 409
    app.stage(key, "ready")  # full recovery, no longer needs partial consent
    app.tick()
    app.tick()
    assert app.backend.reserve.call_count == 1
    previous = doc["run"]["id"]
    app.store.update(previous, state="done", result={"status": "complete"})
    app.store.personal.settle_qa(previous, 0, status="completed")
    app.tick()
    assert app.store.run(other["id"])["state"] == "queued"
    assert app.backend.reserve.call_count == app.demo.pool.submit.call_count == 2


def test_duplicate_tab_upload_and_conflicting_bytes(account, tmp_path):
    """Two retries of the same pending request share one document, dispatch and QA reserve."""
    app = account()
    sid = app.store.create_session()["id"]
    first, _ = app.upload(sid, 1)
    pdf = pdfium.PdfDocument.new()
    pdf.new_page(320, 480).close()
    path = tmp_path / "sample.pdf"
    pdf.save(path)
    pdf.close()
    raw = path.read_bytes()
    turn = dict(
        session=sid,
        question="So sánh hai tài liệu",
        model="gpt-6-luna",
        client_key=str(uuid4()),
        documents=[first["id"]],
    )

    def post(marker):
        return app.client.post(
            "/api/documents",
            files={"file": ("sample.pdf", raw + marker, "application/pdf")},
            data={"turn": json.dumps(turn)},
        )

    with ThreadPoolExecutor(2) as pool:
        replies = list(pool.map(post, [b"%A", b"%A"]))
    assert [r.status_code for r in replies] == [201, 201]
    a, b = (r.json() for r in replies)
    assert a["id"] == b["id"] != first["id"] and a["run"] == b["run"]
    conflict = post(b"%B")
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "idempotency_conflict"
    assert len(app.store.runs(sid)) == 1
    assert app.state.jobs.submit.call_count == 2  # one job for each distinct PDF
    app.stage(first["id"], "ready")
    app.stage(a["id"], "ready")
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda _: app.tick(), range(2)))
    app.demo.pool.submit.assert_called_once()
    run = app.demo.pool.submit.call_args.args[1]
    assert [r["document"] for r in run["reports"]] == [first["id"], a["id"]]
    assert app.backend.reserve.call_count == 1 and app.backend.reserve.call_args.args[1] == "qa"
