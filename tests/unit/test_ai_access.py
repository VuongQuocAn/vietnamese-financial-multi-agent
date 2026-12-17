import hashlib
from decimal import Decimal
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from vietnamese_financial_multi_agent.api.ai_access import _readiness, manage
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


def test_owner_limits_and_readiness_do_not_bypass_budget_or_key(monkeypatch):
    monkeypatch.setenv("FINTRACE_QA_USD", "0.05")
    settings = dict(
        POLICY,
        version=3,
        enabled=True,
        public_paused=True,
        owner_qa_limit=30,
        owner_ocr_limit=300,
        owner_document_limit=20,
        owner_pdf_mb=20,
        public_daily=0.20,
        public_monthly=2,
        owner_daily=0.30,
        owner_monthly=3,
        total_daily=0.50,
        total_monthly=5,
    )
    del settings["days"]
    data = Mock(budget=Decimal("5"), key_ready=True, enabled=True)
    data.access.return_value = {"admin": True}
    data.manage.return_value = "ok"
    assert manage(data, "settings", settings, admin=True) == {"ok": True}
    data.manage.assert_called_once_with("settings", settings)
    with pytest.raises(HTTPException):
        manage(data, "settings", settings | {"owner_pdf_mb": 21}, admin=True)

    owner = dict(
        access=dict(admin=True, qa_enabled=True, ocr_enabled=True, qa_limit=30, ocr_limit=300),
        qa_used=5,
        ocr_used=30,
    )
    totals = dict(
        today_usd=0.3,
        month_usd=4.9,
        reserved_usd=0.06,
        held_usd=0.01,
        unknown_usd=0.05,
        owner_day_usd=0.23,
        owner_month_usd=2.94,
        owner_reserved_usd=0.02,
        public_day_usd=0.07,
        public_month_usd=1.96,
        public_reserved_usd=0.04,
    )
    report = dict(users=[owner], settings=settings, totals=totals)
    result = _readiness(report, data, "gpt-4o-mini")
    assert totals["available_usd"] == totals["owner_available_usd"] == Decimal("0.04")
    assert totals["public_available_usd"] == 0
    assert result["ocr_model"] == "gpt-6-luna" and result["ocr_ready"] and not result["qa_ready"]
    data.budget = Decimal("4.95")
    assert not _readiness(report, data, "gpt-4o-mini")["ocr_ready"]
    data.budget = Decimal("5")
    data.enabled = data.key_ready = False
    assert not _readiness(report, data, "gpt-4o-mini")["ocr_ready"]
