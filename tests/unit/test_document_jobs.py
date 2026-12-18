import json
import threading
import time
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import httpx
import pypdfium2 as pdfium
import pytest
from fastapi import HTTPException
from vietnamese_financial_multi_agent.api import document_jobs as dj
from vietnamese_financial_multi_agent.api.document_jobs import Prediction, metadata_for
from vietnamese_financial_multi_agent.api.document_store import DocumentError, DocumentStore
from vietnamese_financial_multi_agent.core.luna import OcrError
from vietnamese_financial_multi_agent.document_processing.metadata_preflight import (
    core_metadata_resolved,
)


def test_identity_needs_source_and_consensus():
    def entry(name, year, page):
        prediction = Prediction(
            company_name=name,
            reporting_year=year,
            period_text=f"Năm {year}",
            stock_ticker=None,
            reporting_scope=None,
            statement_type="B01",
            content={"blocks": [], "complete": True},
        )
        return {
            "page": page,
            "raw_text": name + f"\nNăm {year}",
            "prediction": prediction.model_dump(),
        }

    digest = "sha256:abc"
    assert core_metadata_resolved(metadata_for([entry("Company A", 2025, 1)], digest), digest)
    assert not core_metadata_resolved(
        metadata_for([entry("Company A", 2025, 1), entry("Company B", 2025, 2)], digest), digest
    )
    bad = entry("Company A", 2025, 1)
    bad["raw_text"] = "2024"
    assert not core_metadata_resolved(metadata_for([bad], digest), digest)
    with pytest.raises(ValueError):
        Prediction.model_validate({"company_name": "ghost"})


def upload(tmp_path, store, count=4):
    path = tmp_path / "a.pdf"
    pdf = pdfium.PdfDocument.new()
    for _ in range(count):
        pdf.new_page(320, 480).close()
    pdf.save(path)
    pdf.close()
    return store.ingest_or_reuse(path, "report.pdf")


def wait_for(store, identifier, stage, timeout=12):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        doc = store.load(identifier)
        if doc.get("stage") == stage:
            return doc
        time.sleep(0.04)
    raise AssertionError((doc.get("stage"), doc["job"], doc.get("pages")))


def test_out_of_order_bounded_retry_reuse_and_restart(tmp_path, monkeypatch):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store)
    calls = []
    barrier = threading.Barrier(2, timeout=4)

    def scan(path, page, dpi):
        return dict(
            route="vision", page=page, raw_text="", coordinates={}, geometry={}, reason="scan"
        )

    monkeypatch.setattr(dj, "inspect_page", scan)
    monkeypatch.setattr(dj, "render_page", lambda path, n, dpi: bytes([n]))

    def read(self, key, page, image, *args, **kwargs):
        calls.append(page)
        if page in (1, 2) and calls.count(page) == 1:
            barrier.wait()
        if page == 1:
            time.sleep(0.1)
        if page == 2 and calls.count(page) == 1:
            raise OcrError("quota")
        assert image == bytes([page])
        return dict(
            company_name="Company",
            reporting_year=2025,
            period_text="Năm 2025",
            stock_ticker=None,
            reporting_scope=None,
            statement_type=None,
            content=dict(
                complete=True,
                blocks=[
                    dict(
                        kind="paragraph",
                        text=f"Company Năm 2025 Page {page}",
                        rows=[],
                        columns=[],
                        uncertain=False,
                    )
                ],
            ),
        )

    monkeypatch.setattr(dj.Luna, "read", read)

    def build(store, identifier, attempt, meta, pages, progress):
        assert [p["page"] for p in pages] == [1, 2, 3, 4]
        assert all(str(p["page"]) == p["raw_text"][-1] for p in pages)
        return dict(filing="FILE", coverage={}, items=[])

    monkeypatch.setattr(dj, "build_document_index", build)
    ident = doc["id"]
    jobs = dj.DocumentJobs(store, workers=2)
    try:
        assert not wait_for(store, ident, "partial")["qa_ready"]
    finally:
        jobs.close()
    jobs = dj.DocumentJobs(store, workers=2)
    try:
        jobs.control(ident, "resume")
        done = wait_for(store, ident, "ready")
        assert done["qa_ready"] and calls.count(1) == 1 and calls.count(2) == 2
        duplicate, created = store.ingest_or_reuse(tmp_path / "a.pdf", "different.pdf")
        assert not created and duplicate["id"] == ident
        other, new = upload(tmp_path, store, 3)
        assert new and other["id"] != ident
        jobs.control(ident, "reprocess")
        done = wait_for(store, ident, "ready")
        assert all(p["state"] == "cached" for p in done["pages"])
        assert len(calls) == 5
    finally:
        jobs.close()


def test_ambiguous_send_no_automatic_repeat(tmp_path, monkeypatch):
    store = DocumentStore(tmp_path / "state")
    (store.root / "documents" / str(uuid4())).mkdir()
    assert list(store.identifiers()) == []
    doc, _ = upload(tmp_path, store, 1)
    seen = []

    def timeout(*args, **kwargs):
        seen.append(1)
        kwargs["before_send"](1)
        raise OcrError("timeout")

    monkeypatch.setattr(dj, "inspect_page", lambda *a: dict(route="vision", reason="scan"))
    monkeypatch.setattr(dj, "render_page", lambda *a: b"page")
    monkeypatch.setattr(dj.Luna, "read", timeout)
    ident = doc["id"]
    jobs = dj.DocumentJobs(store)
    try:
        done = wait_for(store, ident, "failed")
        assert done["pages"][0]["state"] == "uncertain"
        with pytest.raises(DocumentError, match="unknown_cost"):
            jobs.submit(ident, 0, str(uuid4()))
        jobs.control(ident, "resume")
        wait_for(store, ident, "failed")
        assert len(seen) == 1
        jobs.control(ident, "retry", 1)
        wait_for(store, ident, "failed")
        assert len(seen) == 2
    finally:
        jobs.close()


def test_crash_during_pause_and_interrupted_index(tmp_path, monkeypatch):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 1)
    ident = doc["id"]
    calls = []

    def build(*args):
        calls.append(1)
        if len(calls) == 1:
            raise ValueError("interrupt")
        return dict(filing="doc", coverage={}, items=[])

    monkeypatch.setattr(dj, "build_document_index", build)
    doc["metadata"]["accepted"] = True
    doc["metadata"]["values"].update(company_name="Company", reporting_year=2025)
    doc["stage"] = "processing"
    doc["pages"] = [dict(pdf_page=1, state="pending")]
    doc["job"] = dict(
        id=str(uuid4()), revision=1, started_at=dj.now(), phase="extraction", stop_requested="pause"
    )
    doc["_attempts"][doc["job"]["id"]] = dict(key="test", revision=0)
    store.save(doc)
    jobs = dj.DocumentJobs(store)
    try:
        wait_for(store, ident, "paused")
        assert not calls
        jobs.control(ident, "resume")
        assert not wait_for(store, ident, "failed")["qa_ready"]
        jobs.control(ident, "resume")
        assert wait_for(store, ident, "ready")["pages"][0]["state"] == "cached"
    finally:
        jobs.close()


@pytest.mark.parametrize("uncertain", [False, True])
def test_prose_recovery_rotates_once(tmp_path, monkeypatch, uncertain):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 1)
    renders = []

    def inspect(path, page, dpi):
        return dict(route="vision", reason="scan", geometry=dict(dpi=dpi), coordinates={})

    def render(path, page, dpi, rotation=0):
        renders.append((dpi, rotation))
        return b"scan"

    def read(self, key, page, image, *args, **kwargs):
        if len(renders) == 1 and not uncertain:
            raise OcrError("truncated")
        return dict(
            company_name=None,
            reporting_year=None,
            period_text=None,
            stock_ticker=None,
            reporting_scope=None,
            statement_type="B09" if len(renders) == 3 else None,
            content=dict(
                complete=True,
                blocks=[
                    dict(
                        kind="paragraph",
                        text="Mẫu số B09 - DN",
                        rows=[],
                        columns=[],
                        uncertain=uncertain and len(renders) < 3,
                    )
                ],
            ),
        )

    monkeypatch.setattr(dj, "inspect_page", inspect)
    monkeypatch.setattr(dj, "render_page", render)
    monkeypatch.setattr(dj.Luna, "read", read)
    jobs = dj.DocumentJobs(store)
    try:
        result = wait_for(store, doc["id"], "needs_confirmation")
        assert result["pages"][0]["state"] == "completed"
        assert renders == [(150, 0), (200, 0), (250, 180)]
    finally:
        jobs.close()


def test_cloud_restart_preserves_unknown_page(tmp_path):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 1)
    store.personal = Mock()
    store.public_store = SimpleNamespace(public_ids=set())
    doc["stage"] = "processing"
    doc["pages"] = [dict(pdf_page=1, state="extracting", sending=True)]
    doc["job"] = dict(id=str(uuid4()), revision=1, started_at=dj.now(), phase="extraction")
    doc["_attempts"][doc["job"]["id"]] = dict(key="test", revision=0)
    store.save(doc)
    worker = dj.DocumentJobs(store, workers=1)
    try:
        assert store.load(doc["id"])["stage"] == "paused" and not worker.queue
        with pytest.raises(DocumentError):
            worker.control(doc["id"], "reprocess")
        worker.control(doc["id"], "resume")
        assert wait_for(store, doc["id"], "failed")["pages"][0]["state"] == "uncertain"
        store.personal.data.reserve.assert_not_called()
    finally:
        worker.close()


@pytest.mark.parametrize(
    "outcome",
    ["off", "quota", "budget", "success", "timeout", "checkpoint", "revoked", "rate_limit"],
)
def test_personal_vision_preflight_and_settlement(tmp_path, monkeypatch, outcome):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 2)
    key = doc["id"]
    cloud = store.personal = SimpleNamespace(
        data=Mock(),
        enabled=outcome != "off",
        budget=Decimal("5"),
        qa_limit=5,
        ocr_limit=50,
        snapshot=Mock(),
    )
    store.public_store = SimpleNamespace(public_ids=set())
    if outcome == "quota":
        cloud.data.reserve.side_effect = HTTPException(429, "quota")
    if outcome == "budget":
        error = HTTPException(429, "budget")
        error.limit_code = "budget"
        cloud.data.reserve.side_effect = [True, error]
    if outcome == "revoked":
        cloud.data.authorize.side_effect = [None, HTTPException(403, "revoked")]
    if outcome == "checkpoint":

        def persist(identifier, metadata_only=False):
            if metadata_only and any(p.get("sending") for p in store.load(identifier)["pages"]):
                raise HTTPException(503, "offline")

        cloud.snapshot.side_effect = persist
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    monkeypatch.setattr(
        dj,
        "inspect_page",
        lambda *args: dict(route="vision", reason="scan", geometry={}, coordinates={}),
    )
    monkeypatch.setattr(dj, "render_page", lambda *args: b"scan")
    calls = []

    def read(request):
        calls.append(request.url.path)
        if outcome == "timeout" and len(calls) == 2:
            raise httpx.ReadTimeout("offline")
        if outcome == "rate_limit" and len(calls) == 2:
            return httpx.Response(429, json={})
        return vision_ok()

    worker = dj.DocumentJobs(store, workers=1)
    worker.api.http.close()
    worker.api.http = httpx.Client(transport=httpx.MockTransport(read))
    try:
        assert store.load(key)["stage"] == "uploaded"
        worker.submit(key, doc["metadata_revision"], str(uuid4()))
        result = wait_for(
            store,
            key,
            {
                "success": "needs_confirmation",
                "quota": "paused",
                "budget": "paused",
                "timeout": "partial",
                "rate_limit": "partial",
                "revoked": "partial",
            }.get(outcome, "failed"),
        )
        if outcome == "budget":
            assert len(calls) == 1 and cloud.data.settle.call_count == 1
            assert result["job"]["error"]["code"] == "budget"
            assert result["job"]["progress"]["extraction"]["completed_pages"] == 1
        elif outcome in ("off", "quota"):
            assert result["job"]["error"]["code"] == (
                "ai_disabled" if outcome == "off" else "ocr_limit"
            )
            assert not calls and not cloud.data.settle.called
            assert cloud.data.reserve.called == (outcome == "quota")
        else:
            reservations = cloud.data.reserve.call_args_list
            assert len(reservations) == (1 if outcome == "checkpoint" else 2)
            assert cloud.data.settle.call_count == len(reservations)
            for n, entry in enumerate(reservations, start=1):
                request, kind, count, amount = entry.args
                assert request.startswith(f"ocr:{key}:{n}:")
                assert kind == "ocr" and count == 1 and amount == Decimal("0.008")
                if outcome != "checkpoint":
                    cloud.data.authorize.assert_any_call("ocr", request)
                if outcome == "checkpoint" or (n == 2 and outcome == "revoked"):
                    cloud.data.settle.assert_any_call(
                        request, Decimal(0), tokens=0, units=0, status="cancelled"
                    )
                elif n == 2 and outcome in ("timeout", "rate_limit"):
                    cloud.data.settle.assert_any_call(
                        request, None, tokens=0, units=1, status="unknown"
                    )
                else:
                    cloud.data.settle.assert_any_call(
                        request, Decimal("0.0000035"), tokens=15, units=1, status="completed"
                    )
            if outcome == "success":
                worker.control(key, "reprocess")
                assert all(
                    x["state"] == "cached"
                    for x in wait_for(store, key, "needs_confirmation")["pages"]
                )
                assert len(calls) == 2 and cloud.data.reserve.call_count == 2
            elif outcome == "revoked":
                assert len(calls) == 1
            elif outcome in ("timeout", "rate_limit"):
                assert [x["state"] for x in result["pages"]] == ["completed", "uncertain"]
                with pytest.raises(DocumentError, match="unknown_cost"):
                    worker.control(key, "retry", 2)
                worker.control(key, "resume")
                wait_for(store, key, "partial")
                assert len(calls) == 2 and cloud.data.reserve.call_count == 2
            else:
                assert not calls
    finally:
        worker.close()
    assert cloud.snapshot.call_args == ((key,), {})


def vision_ok():
    prediction = dict(
        company_name=None,
        reporting_year=None,
        period_text=None,
        stock_ticker=None,
        reporting_scope=None,
        statement_type=None,
        content=dict(
            complete=True,
            blocks=[dict(kind="paragraph", text="A page", rows=[], columns=[], uncertain=False)],
        ),
    )
    return httpx.Response(
        200,
        json=dict(
            status="completed",
            usage=dict(input_tokens=10, output_tokens=5, total_tokens=15),
            output=[
                dict(
                    type="message",
                    content=[dict(type="output_text", text=json.dumps(prediction))],
                )
            ],
        ),
    )


def test_cloud_24_pages_concurrent_resume_and_paid_retry(tmp_path, monkeypatch):
    """No real provider. Simulate >240 s, a quota pause, process restart and one billed retry."""
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 24)
    ident = doc["id"]
    cloud = store.personal = SimpleNamespace(
        data=Mock(), enabled=True, budget=Decimal("0.05"), snapshot=Mock()
    )
    store.public_store = SimpleNamespace(public_ids=set())
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    monkeypatch.setattr(
        dj,
        "inspect_page",
        lambda *args: dict(route="vision", reason="scan", geometry={}, coordinates={}),
    )
    monkeypatch.setattr(dj, "render_page", lambda *args: b"scan")
    clock = [0]
    monkeypatch.setattr(dj, "time", SimpleNamespace(perf_counter=lambda: clock[0]))
    inflight, complete, costs, calls = {}, set(), [], []
    peak = Decimal(0)
    gate = threading.Barrier(4, timeout=5)
    paused = True

    def hold(request, kind, units, amount, *, budget):
        nonlocal peak
        page = int(request.split(":")[2])
        if paused and len(calls) >= 6:
            raise HTTPException(429, "quota")
        assert kind == "ocr" and units == 1
        assert page not in complete
        assert all(p != page for p, _ in inflight.values())
        inflight[request] = (page, amount)
        total = sum(v for p, v in inflight.values())
        peak = max(peak, total)
        assert total + sum(costs) <= budget
        return True

    def settle(request, amount, *, status, units, tokens):
        page, held = inflight.pop(request)
        assert units == 1 and amount <= held and tokens == 15
        if status == "completed":
            complete.add(page)
        else:
            assert status == "failed"
        costs.append(amount)
        return True

    def http(request):
        clock[0] += 65
        calls.append(request.url.path)
        if len(calls) <= 4:
            gate.wait()
        if not paused and len(calls) == 12:
            return httpx.Response(
                200,
                json=dict(
                    status="incomplete",
                    usage=dict(input_tokens=10, output_tokens=5, total_tokens=15),
                ),
            )
        return vision_ok()

    cloud.data.reserve.side_effect = hold
    cloud.data.settle.side_effect = settle

    def start():
        worker = dj.DocumentJobs(store, workers=4)
        worker.api.http.close()
        worker.api.http = httpx.Client(transport=httpx.MockTransport(http))
        return worker

    worker = start()
    try:
        job, _ = worker.submit(ident, 0, str(uuid4()))
        result = wait_for(store, ident, "paused", timeout=30)
        assert clock[0] > 240 and result["job"]["vision_pages"] == 24 and not inflight
        assert result["job"]["error"]["code"] == "ocr_limit"
        assert len(complete) >= 6 and result["job"]["id"] == job["id"]
    finally:
        worker.close()
    cached = len(complete)
    paused = False
    worker = start()
    try:
        worker.control(ident, "resume")
        result = wait_for(store, ident, "needs_confirmation", timeout=30)
        assert result["job"]["vision_pages"] == 24 - cached
        assert len(calls) == len(costs) == cloud.data.authorize.call_count == 25
        assert len(complete) == 24 and not inflight
        assert Decimal("0.032") <= peak <= Decimal("0.038")
        amounts = [entry.args[3] for entry in cloud.data.reserve.call_args_list]
        assert amounts.count(Decimal("0.014")) == 1
    finally:
        worker.close()


def test_retry_legacy_scan_grid_only_then_stop(tmp_path, monkeypatch):
    store = DocumentStore(tmp_path / "state")
    doc, _ = upload(tmp_path, store, 1)
    key = doc["id"]
    doc.update(
        stage="partial",
        pages=[dict(pdf_page=1, method="vision", state="failed", dpi=200, error="quality")],
    )
    doc["job"] = dict(id=str(uuid4()), revision=1, started_at=dj.now(), phase="extraction")
    doc["_attempts"][doc["job"]["id"]] = dict(key="first", revision=0)
    store.save(doc)
    monkeypatch.setattr(
        dj, "inspect_page", lambda *args: dict(route="vision", reason="scan", geometry={})
    )
    monkeypatch.setattr(dj, "render_page", lambda *args: b"image")
    calls = []

    def reject(self, content, n, image, detail, schema, **kw):
        calls.append((detail, kw["grid"]))
        return {"wrong": "private value"}

    monkeypatch.setattr(dj.Luna, "read", reject)
    jobs = dj.DocumentJobs(store)
    try:
        jobs.control(key, "retry", 1)
        page = wait_for(store, key, "failed")["pages"][0]
        assert page["error"] == "schema" and page["exhausted"]
        assert (
            page["attempts"][0]["reason"] == "quality"
            and len(page["attempts"][0]["fingerprint"]) == 64
        )
        jobs.control(key, "resume")
        wait_for(store, key, "failed")
        assert calls == [("original", True)]
    finally:
        jobs.close()
