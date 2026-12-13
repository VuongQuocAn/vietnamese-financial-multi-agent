"""Local OCR projection, retrieval and pinned PDF anchors. No model downloads."""

import json
from types import SimpleNamespace
from uuid import uuid4

import numpy as np
import pytest
from vietnamese_financial_multi_agent.api import report_assets
from vietnamese_financial_multi_agent.api.cloud import CloudIndex, CloudQuery
from vietnamese_financial_multi_agent.api.document_store import DocumentStore
from vietnamese_financial_multi_agent.api.extraction_sessions import saved_pages


class Encoder:
    """Replace only the offline ONNX model. SQLite, projection and hydration are real."""

    metadata = {"dimensions": 2}

    def __init__(self, cache):
        pass

    def encode(self, texts, **kwargs):
        return np.array([[1, 0] for _ in texts], dtype=np.float32), {}


@pytest.fixture
def upload(tmp_path, monkeypatch):
    monkeypatch.setattr(report_assets, "LocalE5", Encoder)
    monkeypatch.setenv("RAG_MODEL_CACHE", str(tmp_path))
    identifier, attempt = str(uuid4()), str(uuid4())
    store = DocumentStore(tmp_path)
    store.directory(identifier).mkdir()
    meta = dict(stock_ticker="ABC", reporting_year=2025, company_name="Công ty ABC")
    job = dict(id=attempt, state="processing", started_at="2026-01-01")
    store.save(
        dict(
            id=identifier,
            content_id="sha256:" + "1" * 64,
            page_count=2,
            filename="report.pdf",
            state="processing",
            metadata=dict(values=meta, confirmed=True, edits=[]),
            job=job,
            _attempts={attempt: dict(job=job)},
        )
    )
    pages = [
        dict(
            document_id="ABC_2025",
            page=2,
            blocks=[
                dict(type="heading", text="BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH"),
                dict(type="paragraph", text="Đơn vị tính: VND"),
                dict(
                    type="table",
                    table=dict(
                        title="B02",
                        columns=["Chỉ tiêu", "Mã số", "Năm 2025", "Năm 2024"],
                        rows=[
                            ["Doanh thu thuần", "10", "42", "42"],
                            ["Chi phí", "20", "(12)", "-"],
                        ],
                    ),
                ),
            ],
            geometry=dict(width=610, height=781, rotation=90),
            coordinates={
                "/blocks/2/table/rows/0/2": [0.5, 0.2, 0.6, 0.3],
                "/blocks/2/table/rows/0/3": [0.7, 0.2, 0.8, 0.3],
                "/blocks/2/table/rows/1/3": [-1, 0.1, 0.3, 0.2],
            },
        ),
        dict(
            document_id="ABC_2025",
            page=1,
            blocks=[
                dict(type="paragraph", text="CÔNG TY CỔ PHẦN ABC"),
                dict(type="paragraph", text="Báo cáo tài chính riêng"),
            ],
        ),
    ]
    return store, identifier, attempt, meta, pages


def test_publish_search_and_open_the_exact_cell(upload):
    from vietnamese_financial_multi_agent.api.document_index import (
        build_document_index,
        citation_location,
        citation_page,
    )

    store, identifier, attempt, _, _ = upload
    stages = []
    result = build_document_index(*upload, progress=stages.append)
    assert stages == ["canonical", "graph", "retrieval", "visualization"]
    assert result["coverage"]["pages"] == [1, 2]
    items = result["items"]
    assert [i["value"]["raw_value"] for i in items] == ["42", "42", "(12)", "-"]
    assert items[2]["value"]["normalized_value"] == "-12"
    assert items[3]["value"]["normalized_value"] is None
    root = store.root / "eo" / identifier / attempt
    pin = {k: result[k] for k in ("filing", "document_id", "snapshot_id")}
    display = saved_pages(store, dict(document_id=identifier, attempt_id=attempt))[2]
    pointer = "/blocks/2/table/rows/0/3"
    ref = dict(**pin, page=2, page_sha256=display["sha256"], pointer=pointer, source_value="42")
    expected = [0.7, 0.2, 0.8, 0.3]
    assert citation_page(root, ref)["blocks"][2]["table"]["rows"][0][3] == "42"
    assert citation_page(root, dict(ref, page_sha256=None)) is None
    assert citation_location(root, ref)["bbox"] == expected
    assert display["locations"][pointer]["bbox"] == expected
    assert items[1]["sources"][0]["location"]["bbox"] == expected
    assert "/blocks/2/table/rows/1/3" not in display["locations"]
    for key in ("snapshot_id", "page_sha256", "source_value", "document_id", "filing"):
        with pytest.raises(ValueError):
            citation_page(root, {**ref, key: "foreign"})
        assert citation_location(root, {**ref, key: "foreign"}) is None

    doc = store.load(identifier)
    doc.update(state="completed", latest_result=dict(attempt_id=attempt))
    doc["_attempts"][attempt]["job"]["state"] = "completed"
    store.save(doc)
    demo = SimpleNamespace(resolver=SimpleNamespace(metadata={}), store=None)
    cloud = CloudIndex(demo, store)
    try:
        cloud.sync_document(identifier, attempt)
        cloud.sync_document(identifier, attempt)
        summary = cloud.query(CloudQuery())
        assert summary["indexing"] == 0
        assert summary["total_nodes"] == result["counts"]["nodes"]
        found = cloud.query(CloudQuery(scope="search", q="Doanh thu thuần"))
        source = [n for n in found["nodes"] if n["kind"] == "source_fact"]
        assert len(source) == 2
        details = [
            cloud.query(CloudQuery(scope="evidence", node=n["id"], **n["pin"]))["nodes"][0][
                "detail"
            ]
            for n in source
        ]
        assert next(d for d in details if d["pointer"] == pointer)["location"]["bbox"] == expected
    finally:
        cloud.close()


def test_reject_wrong_page_and_recover_without_mutating_snapshot(upload, monkeypatch):
    from vietnamese_financial_multi_agent.api.document_index import build_document_index

    store, identifier, attempt, meta, pages = upload
    target = store.root / "eo" / identifier / attempt
    for invalid in (
        pages[:1],
        [pages[1], pages[1]],
        [pages[0], dict(pages[1], document_id="OTHER_2025")],
    ):
        with pytest.raises(ValueError):
            build_document_index(store, identifier, attempt, meta, invalid)

    def interrupt(*args, **kwargs):
        raise RuntimeError("interrupted")

    with monkeypatch.context() as fault:
        fault.setattr(report_assets, "build_graph", interrupt)
        with pytest.raises(RuntimeError, match="interrupted"):
            build_document_index(*upload)
        assert not target.exists()
    with monkeypatch.context() as fault:
        fault.setattr(report_assets.HybridChunkRetrieval, "build", interrupt)
        with pytest.raises(RuntimeError, match="interrupted"):
            build_document_index(*upload)
        assert not target.exists()
    start = build_document_index(*upload)
    graph = target / "corpus/ABC_2025/graph.json"
    stamp = graph.stat().st_mtime_ns
    assert build_document_index(*upload)["snapshot_id"] == start["snapshot_id"]
    assert graph.stat().st_mtime_ns == stamp
    pages[0]["blocks"][2]["table"]["rows"][0][3] = "99"
    with pytest.raises(ValueError):
        build_document_index(*upload)
    assert graph.stat().st_mtime_ns == stamp
    assert (
        json.loads((target / "pages/ABC/2025/page_0002.json").read_bytes())["blocks"][2]["table"][
            "rows"
        ][0][3]
        == "42"
    )

    pages[0]["blocks"][2]["table"]["rows"][0][3] = "42"
    (target / "index/vectors.npy").write_bytes(b"broken")
    with pytest.raises(ValueError):
        build_document_index(*upload)


def test_same_name_different_pdf_and_metadata_correction_keep_distinct_pins(upload):
    from vietnamese_financial_multi_agent.api.document_index import build_document_index

    store, identifier, first, meta, pages = upload
    original = build_document_index(*upload)
    copy = store.load(identifier)
    second_doc, second_attempt = str(uuid4()), str(uuid4())
    store.directory(second_doc).mkdir()
    job = dict(id=second_attempt, state="processing")
    copy.update(
        id=second_doc,
        content_id="sha256:" + "2" * 64,
        _attempts={second_attempt: dict(job=job)},
        job=job,
    )
    store.save(copy)
    second = build_document_index(store, second_doc, second_attempt, meta, pages)
    assert original["snapshot_id"] != second["snapshot_id"]
    revision = str(uuid4())
    copy["metadata"]["values"] = corrected = dict(meta, company_name="ABC corrected")
    job = copy["job"] = dict(id=revision, state="processing")
    copy["_attempts"][revision] = dict(job=job)
    store.save(copy)
    changed = build_document_index(store, second_doc, revision, corrected, pages)
    assert second["snapshot_id"] != changed["snapshot_id"]
    for attempt, name in ((second_attempt, "Công ty ABC"), (revision, "ABC corrected")):
        resolver = report_assets.resolver_at(store.root / "eo" / second_doc / attempt)
        assert resolver.metadata["ABC_2025"]["company_name"] == name


def test_upload_share_counts_do_not_inherit_money_or_change_legacy_import(upload):
    from vietnamese_financial_multi_agent.api.document_index import build_document_index

    store, identifier, attempt, _, pages = upload
    pages[0]["blocks"] = [
        dict(type="heading", text="THUYẾT MINH BÁO CÁO TÀI CHÍNH"),
        dict(type="paragraph", text="Đơn vị tính: VND"),
        dict(
            type="table",
            table=dict(
                title="Cổ phiếu",
                columns=["Chỉ tiêu", "31/12/2025"],
                rows=[
                    ["Số lượng cổ phiếu đang lưu hành", "1.500"],
                    ["- Cổ phiếu phổ thông", "1.500"],
                    ["Mệnh giá cổ phiếu", "10.000"],
                    ["Cổ phiếu phổ thông đang lưu hành bình quân", "1.230"],
                    ["Cổ tức đã chia", "123.000"],
                ],
            ),
        ),
        dict(
            type="table",
            table=dict(
                title="",
                columns=[
                    "Chỉ tiêu",
                    "31/12/2025\nTỉ lệ",
                    "31/12/2025\nThời gian quá hạn",
                    "31/12/2025\nVND",
                ],
                rows=[["Khoản phải thu", "7,5%", "> 3 năm", "100"]],
            ),
        ),
    ]
    pages[0]["coordinates"] = {}
    result = build_document_index(*upload)
    items = result["items"]
    for i in (0, 1, 3, 5, 6):
        item = items[i]
        assert item["value"]["unit"] is None
        assert item["context"]["currency"] is None
        assert item["context"]["scale"] is None
        assert item["quality"]["decision"] == "insufficient"
    assert items[0]["value"]["normalized_value"] == "1500"
    assert items[2]["value"]["unit"] == items[4]["value"]["unit"] == "VND"
    source = store.root / "eo" / identifier / attempt / "pages"
    legacy, old, _, _ = report_assets.import_refined_document(source, "ABC_2025")
    assert old[0].value.unit == "VND"
    assert result["snapshot_id"] != legacy["snapshot_id"]
