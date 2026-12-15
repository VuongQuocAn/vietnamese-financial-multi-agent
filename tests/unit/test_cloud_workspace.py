"""Cloud transport and restart checks. These never connect to Supabase."""

import asyncio
import base64
import json
import time
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from vietnamese_financial_multi_agent.api.cloud_auth import identity
from vietnamese_financial_multi_agent.api.personal_workspace import Workspace
from vietnamese_financial_multi_agent.web_demo import Store, create_app


def test_invalid_cloud_configuration_fails_closed(tmp_path, monkeypatch):
    monkeypatch.setenv("FINTRACE_MODE", "cloud")
    monkeypatch.delenv("FINTRACE_PUBLIC_LIBRARY", raising=False)
    with pytest.raises(RuntimeError, match="cloud configuration"):
        create_app(tmp_path, tmp_path)
    assert not (tmp_path / "sessions.sqlite3").exists()


def test_auth_requires_valid_claims_and_matching_auth_response():
    owner = str(uuid4())
    url = "https://test.supabase.co"

    def response(request):
        assert request.url.path == "/auth/v1/user"
        return httpx.Response(200, json={"id": owner})

    async def check():
        async with httpx.AsyncClient(
            base_url=url, transport=httpx.MockTransport(response)
        ) as client:

            def token(**extra):
                body = dict(
                    sub=owner,
                    iss=url + "/auth/v1",
                    role="authenticated",
                    aud="authenticated",
                    exp=int(time.time()) + 60,
                )
                encoded = base64.urlsafe_b64encode(json.dumps(body | extra).encode()).decode()
                return f"Bearer mock.{encoded}.mock"

            assert (await identity(client, token()))[0] == owner
            for attr in (
                dict(exp=0),
                dict(role="anon"),
                dict(iss="test"),
                dict(aud="test"),
                dict(sub=str(uuid4())),
            ):
                with pytest.raises(HTTPException) as error:
                    await identity(client, token(**attr))
                assert error.value.status_code == 401

    asyncio.run(check())


def test_replay_after_restart_with_new_events_first(tmp_path, monkeypatch):
    # In-memory stand-in only for the PostgREST transport. Use real SQLite and event cursors.
    rows = {"conversations": {}, "messages": {}, "feedback": {}}
    backend = Mock()
    backend.save.side_effect = lambda table, row: rows[table].update({row["id"]: row})
    backend.rows.side_effect = lambda table, **kw: [
        r for r in rows[table].values() if all(r[k] == v for k, v in kw.items())
    ]
    monkeypatch.setattr(
        "vietnamese_financial_multi_agent.api.personal_workspace.PersonalData",
        lambda owner: backend,
    )
    seed = Store(tmp_path / "seed")
    seed.event("public", {"stage": "sample"})

    def boot(path):
        store = Store(tmp_path / path)
        workspace = Workspace(str(uuid4()), SimpleNamespace(public_ids=set()), seed)
        workspace.enabled = True
        workspace.restore_sessions(store)
        return store

    first = boot("first")
    sid = first.create_session()["id"]
    record, _ = first.enqueue(sid, str(uuid4()), "Doanh thu năm 2025?")
    first.event(record["id"], dict(stage="final"))
    first.update(record["id"], state="done", result=dict(status="complete"))
    first.personal.save_run(record["id"])
    cursor = first.events(record["id"])[0]["seq"]
    first.db.close()
    second = boot("second")
    assert not second.runs(sid)
    second.event("new", dict(stage="start"))
    second.personal.load_history(sid)
    assert second.events("new")[0]["seq"] > cursor
    assert second.events(record["id"])[0]["seq"] == cursor
    assert not second.events(record["id"], cursor)
    assert second.runs(sid)[0]["state"] == "done"
    second.db.close()
    seed.db.close()
