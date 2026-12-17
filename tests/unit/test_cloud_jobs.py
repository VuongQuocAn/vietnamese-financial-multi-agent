"""Portfolio admission, durable resume and stream cursors, with no external services."""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from vietnamese_financial_multi_agent.api import cloud_auth
from vietnamese_financial_multi_agent.api.document_jobs import DocumentJobs
from vietnamese_financial_multi_agent.api.document_store import DocumentError, DocumentStore
from vietnamese_financial_multi_agent.api.personal_data import PersonalData
from vietnamese_financial_multi_agent.api.personal_workspace import Workspace
from vietnamese_financial_multi_agent.web_demo import Store, _workspace_app


def test_portfolio_denies_direct_jobs_even_with_approved_identity(tmp_path, monkeypatch):
    for name, value in {
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "test",
        "FINTRACE_SUPABASE_SECRET_KEY": "test",
        "FINTRACE_PUBLIC_LIBRARY": str(tmp_path),
        "FINTRACE_AI_ENABLED": "1",
        "CONTAINER_APP_NAME": "test",
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("FINTRACE_JOBS_ENABLED", raising=False)
    owner = str(uuid4())
    with PersonalData(owner) as default:
        assert not default.enabled and not default.jobs_enabled
    monkeypatch.setenv("FINTRACE_JOBS_ENABLED", "0")
    user = Mock(data=PersonalData(owner))
    user.data._rpc = Mock(
        return_value=dict(status="approved", qa_enabled=True, ocr=True, admin=False)
    )
    monkeypatch.setattr(cloud_auth, "identity", AsyncMock(return_value=(owner, 5000000000)))
    monkeypatch.setattr(cloud_auth, "Workspace", lambda *_: user)
    monkeypatch.setattr(cloud_auth, "public_seed", lambda *_: SimpleNamespace(public_ids=set()))
    seed = Store(tmp_path / "seed")

    def factory(*args, **kwargs):
        app = FastAPI()
        app.state.demo = SimpleNamespace(store=seed)
        return app

    uid = uuid4()
    try:
        with TestClient(cloud_auth.cloud_app(tmp_path, None, factory)) as client:
            for path in [
                "documents",
                f"documents/{uid}/process",
                f"documents/{uid}/processing/resume",
                f"documents/{uid}/processing/retry",
                f"documents/{uid}/processing/reprocess",
                f"attachments/{uid}/retry",
                f"sessions/{uid}/runs",
            ]:
                assert client.post("/api/" + path).status_code == 403
            assert client.patch(f"/api/documents/{uid}/metadata").status_code == 403
            with pytest.raises(HTTPException):
                user.data.reserve("fixture", "qa", 1, Decimal(".05"))
            with pytest.raises(HTTPException):
                user.data.authorize("ocr", "fixture")
            assert all(call.args == ("access",) for call in user.data._rpc.call_args_list)
    finally:
        seed.db.close()
    monkeypatch.setenv("FINTRACE_JOBS_ENABLED", "1")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with PersonalData(owner) as unconfigured:
        assert not unconfigured.enabled and not unconfigured.key_ready
    monkeypatch.setenv("OPENAI_API_KEY", "offline-fixture")
    with PersonalData(owner) as demo:
        assert demo.enabled and demo.jobs_enabled


def test_resume_requires_durable_checkpoint(tmp_path, monkeypatch):
    store = DocumentStore(tmp_path / "empty-cache")
    key, attempt = str(uuid4()), str(uuid4())
    backend = Mock()
    backend.rows.return_value = [
        dict(
            id=key,
            snapshot_path=None,
            display_name="fixture",
            payload=dict(
                id=key,
                stage="processing",
                metadata=dict(confirmed=False, edits=[]),
                pages=[dict(pdf_page=1, state="extracting", sending=True)],
                page_count=1,
                filename="fixture.pdf",
                job=dict(id=attempt, revision=1, phase="extraction"),
                _attempts={attempt: {}},
            ),
        )
    ]
    monkeypatch.setattr(
        "vietnamese_financial_multi_agent.api.personal_workspace.PersonalData",
        lambda owner: backend,
    )
    workspace = Workspace(
        str(uuid4()), SimpleNamespace(public_ids=set()), Mock(sessions=lambda: [])
    )
    workspace.restore_documents(store)
    backend.recover.assert_called_once()
    doc = store.load(key)
    assert doc["stage"] == "paused" and doc["job"]["id"] == attempt
    assert doc["pages"][0]["state"] == "uncertain"
    jobs = DocumentJobs(store)
    try:
        store.personal.data.jobs_enabled = False
        for action in ("resume", "retry", "reprocess"):
            with pytest.raises(DocumentError, match="jobs_disabled"):
                jobs.control(key, action)
        store.personal.data.jobs_enabled = True
        with pytest.raises(DocumentError, match="unknown_cost"):
            jobs.control(key, "retry", 1)
        assert store.load(key)["pages"][0]["state"] == "uncertain"
        backend.save.assert_not_called()
        # A retryable, known failure must still wait for a durable enqueue.
        doc["pages"][0].update(state="failed", sending=False)
        store.save(doc)
        backend.save.side_effect = HTTPException(503)
        with pytest.raises(HTTPException):
            jobs.control(key, "retry", 1)
        assert not jobs.queue and jobs.active is None
        assert store.load(key)["pages"][0]["state"] == "failed"
        assert store.load(key)["stage"] == "paused"
        backend.save.assert_called_once()
        backend.reserve.assert_not_called()
    finally:
        jobs.close()


def test_resume_event_stream_is_read_only(tmp_path):
    store = Store(tmp_path / "state")
    try:
        sid = store.create_session()["id"]
        key = str(uuid4())
        run, _ = store.enqueue(sid, key, "fixture")
        run_id = run["id"]
        store.event(run_id, {"stage": "coordinator"})
        cursor = store.events(run_id)[0]["seq"]
        store.event(run_id, {"stage": "final"})
        store.update(run_id, state="done", result={"status": "complete"})
        app = _workspace_app(tmp_path, tmp_path, None, "0", personal=Mock())
        app.state.demo = Mock(store=store)
        path = f"/api/runs/{run_id}/events"
        # The fixture already owns a Store. Avoid unrelated model/bootstrap lifespan.
        client = TestClient(app)
        response = client.get(path, headers={"Last-Event-ID": str(cursor)})
        assert "coordinator" not in response.text and "final" in response.text
        assert response.text.count("event: finished") == 1
        assert client.get(path).text.count("id: ") == 2
        assert client.get(path + "?after=9223372036854775808").status_code == 422
        assert not store.enqueue(sid, key, "fixture")[1]
        app.state.demo.pool.submit.assert_not_called()
    finally:
        store.db.close()
