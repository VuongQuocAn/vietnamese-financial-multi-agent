import concurrent.futures as cf

import httpx
import pytest
from vietnamese_financial_multi_agent.core.luna import Ledger, Luna, OcrError


def test_reservations_include_unknown_and_inflight(tmp_path):
    path = tmp_path / "ledger.sqlite"
    ledger = Ledger(path, "0.015")

    def reserve(i):
        try:
            return ledger.reserve("digest", i, 10_000, 10_000)
        except OcrError as e:
            assert e.code == "budget"

    with cf.ThreadPoolExecutor(8) as pool:
        ids = [x for x in pool.map(reserve, range(20)) if x]
    assert len(ids) == 2
    ledger.settle(ids[0], {"input_tokens": 1000, "output_tokens": 1000}, "ok", 20)
    ledger.close()
    ledger = Ledger(path, "0.015")
    assert ledger.totals() == {
        "known": 600000,
        "unknown": 6250000,
        "reserved": 0,
        "remaining": 8150000,
    }
    ledger.close()


@pytest.mark.parametrize(
    "status,body,code",
    [
        (429, {}, "rate_limit"),
        (401, {}, "authentication"),
        (400, {}, "invalid_request"),
        (429, {"error": {"code": "insufficient_quota"}}, "quota"),
        (200, {"status": "incomplete"}, "truncated"),
        (200, {"status": "completed", "output": []}, "invalid_output"),
        (0, {}, "timeout"),
    ],
)
def test_luna_error_without_payload_leak(tmp_path, monkeypatch, status, body, code):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")

    def handler(req):
        assert req.url.path == "/v1/responses"
        assert b"gpt-6-luna" in req.content
        if not status:
            raise httpx.ReadTimeout("secret")
        return httpx.Response(status, json=body, headers={"Retry-After": "5"})

    api = Luna(tmp_path, transport=httpx.MockTransport(handler))
    with pytest.raises(OcrError) as exc:
        api.read("doc", 1, b"image", "high", {"type": "object"})
    assert exc.value.code == code and "secret" not in str(exc.value)
    if code == "rate_limit":
        assert exc.value.delay >= 5
    assert api.ledger.totals()["unknown"] > 0
    api.close()
