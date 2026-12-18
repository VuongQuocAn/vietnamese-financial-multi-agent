"""No live calls. The sparse Canonical/EF-EG, SQLite and citation path are real."""

from types import SimpleNamespace

import pytest
from vietnamese_financial_multi_agent.api import document_jobs as dj
from vietnamese_financial_multi_agent.api.chat_attachments import sync_attachment
from vietnamese_financial_multi_agent.api.document_index import citation_page
from vietnamese_financial_multi_agent.api.document_store import DocumentError, restore_partial
from vietnamese_financial_multi_agent.api.extraction_sessions import read_result, saved_pages
from vietnamese_financial_multi_agent.api.report_assets import AttachedReports
from vietnamese_financial_multi_agent.document_processing.metadata_preflight import MetadataValues
from vietnamese_financial_multi_agent.tools.eo_v2_evidence import EvidenceWorkspace
from vietnamese_financial_multi_agent.web_demo import (
    ObservedHybrid,
    Store,
    WebObservation,
    coverage_call,
)

from .test_document_index import upload as index_upload  # noqa: F401
from .test_document_jobs import upload as generate_pdf
from .test_document_jobs import wait_for


@pytest.fixture
def gap(tmp_path, index_upload):  # noqa: F811
    store, _, _, meta, (table, cover) = index_upload
    doc, _ = generate_pdf(tmp_path, store, 3)
    doc["metadata"].update(accepted=True, values=meta)
    doc.update(
        stage="partial",
        pages=[
            dict(pdf_page=1, state="completed"),
            dict(pdf_page=2, state="failed", error="quality"),
            dict(pdf_page=3, state="cached"),
        ],
    )
    store.save(doc)
    cache = store.directory(doc["id"]) / "pages" / dj.STRATEGY
    cache.mkdir(parents=True)
    for n, original in ((1, cover), (3, table)):
        page = dict(
            original,
            page=n,
            document_id=doc["content_id"],
            model="native",
            warnings=[],
            status="accepted",
            statement_type="B02" if n == 3 else None,
            raw_text="Test",
            prediction={},
        )
        dj.atomic_json(
            cache / f"{n}.json",
            dict(
                page=page,
                key=dj.digest([doc["content_id"], n, dj.STRATEGY]),
                sha256=dj.digest(page),
                method="native",
            ),
        )
    return store, doc["id"]


def test_opt_in_sparse_index_and_immutable_recovery(gap, monkeypatch):
    store, key = gap
    calls = []
    jobs = dj.DocumentJobs(store)

    def scan(path, page, dpi):
        calls.append(page)
        if len(calls) == 1:
            raise dj.OcrError("quality")
        return dict(
            route="blank",
            page=page,
            raw_text="",
            output=dict(complete=True, blocks=[]),
            coordinates={},
            geometry={},
            reason="blank",
        )

    monkeypatch.setattr(dj, "inspect_page", scan)
    monkeypatch.setattr(dj.Luna, "read", lambda *a, **k: pytest.fail("unexpected vision"))
    try:
        assert not store.load(key)["qa_ready"]
        jobs.control(key, "partial")
        doc = wait_for(store, key, "ready")
        assert doc["qa_ready"] and not calls
        assert doc["coverage"] == dict(
            total_pages=3, verified_pages=[1, 3], missing_pages=[2], partial=True
        )
        old = doc["latest_result"]["attempt_id"]
        root = store.root / "eo" / key / old
        before = (root / "ready.json").read_bytes()
        data = read_result(store, key, old)
        assert [p["pdf_page"] for p in data["invalid_pages"]] == [2]
        assert {i["sources"][0]["pdf_page"] for i in data["items"]} == {3}
        pages = saved_pages(store, data)
        assert set(pages) == {1, 3}
        pin = {k: doc["_index"][k] for k in ("filing", "document_id", "snapshot_id")}
        chat = Store(store.root / "sessions")
        chat.documents = store
        pinned = chat.create_session(dict(document=key, attempt=old, filing=pin["filing"]))["id"]
        following = chat.create_session()["id"]
        chat.attach(following, key)
        sync_attachment(chat, doc)
        assert chat.reports(following)[0]["coverage"] == doc["coverage"]
        ref = dict(
            **pin,
            page=3,
            page_sha256=pages[3]["sha256"],
            pointer="/blocks/2/table/rows/0/3",
            source_value="42",
        )
        jobs.control(key, "retry", 2)
        failed = wait_for(store, key, "ready")
        assert failed["qa_ready"] and failed["latest_result"] == doc["latest_result"]
        assert failed["job"]["error"]
        interrupted = dict(failed, stage="paused", qa_ready=False)
        restore_partial(interrupted)
        assert interrupted["qa_ready"]
        interrupted.update(_attempts={}, stage="paused", qa_ready=False)
        restore_partial(interrupted)
        assert not interrupted["qa_ready"]
        jobs.control(key, "resume")
        done = wait_for(store, key, "ready")
        assert calls == [2, 2] and not done["coverage"]["partial"], done["job"]
        assert done["latest_result"]["attempt_id"] != old
        sync_attachment(chat, done)
        assert chat.reports(following)[0]["attempt"] == done["latest_result"]["attempt_id"]
        assert chat.reports(pinned)[0]["coverage"] == doc["coverage"]
        chat.db.close()
        assert (root / "ready.json").read_bytes() == before
        assert citation_page(root, ref)["page"] == 3
        reports = AttachedReports(store, [dict(document=key, attempt=old, filing=pin["filing"])])
        try:
            assert reports.partial_coverage[pin["filing"]] == doc["coverage"]

            def deny(request):
                assert "coverage_supported" in request.output_spec.json_schema["required"]
                assert pin["filing"] in request.messages[0].content
                return SimpleNamespace(
                    status="success",
                    error=None,
                    output=SimpleNamespace(payload={"coverage_supported": False}),
                )

            agent = ObservedHybrid(
                SimpleNamespace(generate=deny),
                EvidenceWorkspace(reports, reports),
                "Liệt kê đầy đủ tất cả khoản mục trên toàn báo cáo.",
                "test",
                pin["filing"],
                observer=lambda _: None,
                uploaded_report=True,
            )
            assert agent.run()["coverage_blocked"] and agent.calls == 1
        finally:
            reports.close()
    finally:
        jobs.close()


def test_unknown_send_excluded_and_never_retried(gap):
    store, key = gap
    doc = store.load(key)
    doc["pages"][1].update(state="uncertain", sending=True)
    doc["metadata"]["accepted"] = False
    doc["metadata"]["values"].update(reporting_period=None, reporting_scope=None)
    store.save(doc)
    jobs = dj.DocumentJobs(store)
    try:
        jobs.control(key, "partial")
        review = wait_for(store, key, "needs_confirmation")
        values = MetadataValues.model_validate(review["metadata"]["values"])
        confirmed = store.patch(key, review["metadata_revision"], True, values)
        jobs.submit(key, confirmed["metadata_revision"], "confirm")
        published = wait_for(store, key, "ready")
        assert published["job"]["cache_only"]
        assert published["pages"][1]["sending"]
        assert published["coverage"]["missing_pages"] == [2]
        with pytest.raises(DocumentError):
            jobs.control(key, "resume")
    finally:
        jobs.close()


def test_partial_qa_needs_scope_verdict_and_pinned_citations():
    scopes = {"ABC": dict(total_pages=3, missing_pages=[2], verified_pages=[1, 3])}
    workspace = SimpleNamespace(resolver=SimpleNamespace(partial_coverage=scopes))
    schema = dict(properties={}, required=[])

    def run(plan, check, page):
        responses = iter([plan, check])

        def model(role, prompt, content, schema):
            assert "coverage_supported" in schema["required"] and '"ABC": [2]' in prompt
            return next(responses)

        def execute():
            for role in ("coordinator", "verification"):
                coverage_call(workspace, model, role, "", "", schema)
            return dict(status="complete", answer="42", citations=[dict(filing="ABC", page=page)])

        return WebObservation.run(SimpleNamespace(workspace=workspace, _run=execute))

    def yes():
        return {"coverage_supported": True}

    assert run(yes(), yes(), 3)["status"] == "complete"
    for result in (
        run({}, yes(), 1),
        run(yes(), {"coverage_supported": False}, 3),
        run(yes(), yes(), 2),
    ):
        assert result["status"] == "blocked" and not result["citations"] and not result["answer"]
    assert schema == dict(properties={}, required=[])
