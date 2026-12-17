import json
from decimal import Decimal
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from vietnamese_financial_multi_agent.api.personal_data import PersonalData


@pytest.fixture
def account(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("FINTRACE_SUPABASE_SECRET_KEY", "sb_secret_test")
    store = PersonalData(str(uuid4()))
    store.close()
    yield store
    store.close()


def test_owner_cannot_be_replaced_by_input(account):
    doc, other = str(uuid4()), str(uuid4())
    observed = []

    def handler(request):
        observed.append(request.method)
        if request.method == "POST":
            assert json.loads(request.content)["owner_id"] == account.owner
            return httpx.Response(201, json=[{"id": doc}])
        if request.url.path.startswith("/storage/"):
            assert request.url.path.endswith(f"/{account.owner}/{doc}/original.pdf")
            assert request.url.params.get("cacheNonce")
            return httpx.Response(200, content=b"owned")
        assert request.url.params["owner_id"] == f"eq.{account.owner}"
        assert request.url.params["id"] == "eq." + doc
        return httpx.Response(200, json=[])

    account.client = httpx.Client(
        base_url="https://example.test", transport=httpx.MockTransport(handler)
    )
    account.save("documents", {"id": doc, "owner_id": other})
    account.rows("documents", owner_id=other, id=doc, select="id,storage_path")
    assert account.download(f"{doc}/original.pdf") == b"owned"
    account.delete("documents", id=doc, owner_id=other)
    with pytest.raises(ValueError):
        account.delete("documents", owner_id=other)
    with pytest.raises(ValueError):
        account.rows("messages", select="*,documents(*)")
    with pytest.raises(ValueError):
        account.remove([f"{doc}/../../{other}/private"])
    assert observed == ["POST", "GET", "GET", "DELETE"]


def test_quota_no_duplicate_and_private_errors(account):
    account.enabled = True
    results = iter(["ok", "duplicate", "busy", "quota", "budget"])

    def handler(request):
        body = json.loads(request.content)
        assert body["p_owner"] == account.owner
        if request.url.path.endswith("fintrace_reserve"):
            assert body["p_amount"] == "0.000001"
            return httpx.Response(200, json=next(results))
        if request.url.path.endswith("fintrace_settle"):
            assert body["p_status"] == "unknown"
            return httpx.Response(200, json=True)
        return httpx.Response(503, content=b"private auth error")

    account.client = httpx.Client(
        base_url="https://example.test", transport=httpx.MockTransport(handler)
    )
    args = ("request", "ocr", 2, Decimal("0.000001"))
    assert account.reserve(*args)
    assert not account.reserve(*args)
    for _ in range(3):
        with pytest.raises(HTTPException) as err:
            account.reserve(*args)
        assert err.value.status_code == 429
    assert account.settle("request", None)
    with pytest.raises(HTTPException) as err:
        account.usage()
    assert err.value.status_code == 503
    assert "private" not in str(err.value)


def test_access_requires_deployment_and_unknown_page_is_not_retried(account):
    def handler(request):
        if request.url.path.endswith("fintrace_access"):
            return httpx.Response(200, json=dict(admin=True, ocr_enabled=True, qa_enabled=True))
        return httpx.Response(200, json="unknown")

    account.client = httpx.Client(
        base_url="https://example.test", transport=httpx.MockTransport(handler)
    )
    account.enabled = False
    access = account.access()
    assert access["admin"] and not access["ocr_enabled"] and not access["qa_enabled"]
    assert access["ocr_max_usd_per_request"] == 0.014
    account.enabled = True
    with pytest.raises(HTTPException) as exc:
        account.reserve("test", "ocr", 1, Decimal("0.014"))
    assert exc.value.status_code == 409
