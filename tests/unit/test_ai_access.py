import hashlib
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from vietnamese_financial_multi_agent.api.ai_access import manage
from vietnamese_financial_multi_agent.api.cloud_auth import MinuteLimits

POLICY = dict(qa=True, ocr=False, qa_limit=5, ocr_limit=30, document_limit=3, pdf_mb=20, days=7)


def test_actions_are_scoped_and_identity_cannot_be_injected():
    data = Mock()
    data.access.return_value = {"admin": False}
    for action, payload, admin, expected in [
        ("grant", POLICY, False, 404),
        ("grant", POLICY, True, 403),
        ("request", {"owner_id": str(uuid4())}, False, 422),
        ("redeem", {"code": "not-a-code"}, False, 422),
        ("stop", {}, True, 403),
    ]:
        with pytest.raises(HTTPException) as error:
            manage(data, action, payload, admin=admin)
        assert error.value.status_code == expected
    data.manage.assert_not_called()
    data.access.return_value = {"admin": True}
    for extra in (dict(admin=True), dict(days=-1), dict(qa_limit=1000), dict(qa=False)):
        with pytest.raises(HTTPException):
            manage(data, "grant", POLICY | extra | {"owner_id": str(uuid4())}, admin=True)
    data.manage.assert_not_called()


def test_invite_roundtrip_only_sends_digest_to_database():
    data = Mock()
    data.access.return_value = {"admin": True}
    data.manage.return_value = "ok"
    payload = POLICY | {"validity_days": 1}
    code = manage(data, "invite", payload, admin=True)["code"]
    digest = hashlib.sha256(code.encode()).hexdigest()
    data.manage.assert_called_once_with("invite", payload | {"digest": digest})
    data.manage.return_value = "invalid"
    with pytest.raises(HTTPException) as error:
        manage(data, "redeem", {"code": code}, admin=False)
    assert code not in error.value.detail
    data.manage.assert_called_with("redeem", {"digest": digest})


def test_rate_limit_isolated_by_actor_and_route(monkeypatch):
    monkeypatch.setattr("time.monotonic", lambda: 10)
    limits = MinuteLimits()
    limits.check("access", "a", 1)
    with pytest.raises(HTTPException) as error:
        limits.check("access", "a", 1)
    assert error.value.status_code == 429
    limits.check("account", "a", 1)
    limits.check("access", "b", 1)
    monkeypatch.setattr("time.monotonic", lambda: 61)
    limits.check("access", "a", 1)
