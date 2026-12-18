"""Visualization API on small real EF-EG imports. No OCR or model access."""

import json
from time import monotonic, sleep
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from vietnamese_financial_multi_agent.api.report_assets import resolver_at
from vietnamese_financial_multi_agent.core.persistence import atomic_json
from vietnamese_financial_multi_agent.evidence.graph import build_graph
from vietnamese_financial_multi_agent.evidence.refined_import import import_refined_document
from vietnamese_financial_multi_agent.web_demo import Store, create_app


@pytest.fixture
def graph(tmp_path):
    filing = "XYZ_2025"
    pages = tmp_path / "pages"
    path = pages / "XYZ/2025/page_0001.json"
    path.parent.mkdir(parents=True)
    table = dict(
        title="B02", columns=["Tên", "2025", "2024"], rows=[["Doanh thu thuần", "42", "42"]]
    )
    atomic_json(
        path,
        dict(
            document_id=filing,
            page=1,
            blocks=[
                dict(type="table", table=table),
                dict(type="paragraph", text="Thông tin"),
                dict(type="heading", text="BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH"),
            ],
        ),
    )
    manifest, facts, evidence, _ = import_refined_document(pages, filing)
    bundle = tmp_path / "corpus" / filing
    bundle.mkdir(parents=True)
    raw = build_graph(facts, evidence).model_dump(mode="json")
    atomic_json(bundle / "graph.json", raw)
    atomic_json(bundle / "manifest.json", manifest)
    atomic_json(
        bundle / "canonical-facts.json",
        dict(observations=[f.model_dump(mode="json") for f in facts]),
    )
    identity = dict(document_id=manifest["document_id"], snapshot_id=manifest["snapshot_id"])
    atomic_json(
        bundle.parent / "catalog-index.json",
        dict(
            version="vifinbench-json-corpus-v1", documents={filing: dict(bundle=filing, **identity)}
        ),
    )
    atomic_json(
        tmp_path / "metadata.json",
        {
            filing: dict(
                ticker="XYZ",
                fiscal_year=2025,
                statement_scope="unknown",
                company_name="Công ty A",
                aliases=[],
            )
        },
    )
    store = Store(tmp_path)
    run = str(uuid4())
    refs = [
        dict(
            **identity,
            filing=filing,
            page=1,
            page_sha256=manifest["pages"][0]["sha256"],
            pointer=f"/blocks/0/table/rows/0/{col}",
            source_value="42",
        )
        for col in (1, 2, 2)
    ]
    refs[2]["snapshot_id"] = "different"
    refs.extend([dict(refs[0], source_value="41"), dict(refs[0], page_sha256="foreign")])
    row_ref = dict(refs[0], pointer="/blocks/0/table/rows/0", source_value=table["rows"][0])
    refs.extend([row_ref, dict(row_ref, source_value=["Doanh thu thuần", "42", "-"])])
    with store.db:
        store.db.execute(
            "INSERT INTO runs(id,state,result) VALUES (?, 'done', ?)",
            (run, json.dumps(dict(citations=refs))),
        )
    demo = SimpleNamespace(resolver=resolver_at(tmp_path), store=store, close=store.db.close)
    with TestClient(create_app(tmp_path, tmp_path, demo=demo)) as client:
        yield client, dict(filing=filing, **identity), raw, run


def cloud(client, **params):
    response = client.get("/api/cloud", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_overview_membership_summary_and_accentless_search(graph):
    client, pin, raw, _ = graph
    deadline = monotonic() + 5
    while (result := cloud(client, scope="universe")).get("indexing") and monotonic() < deadline:
        sleep(0.05)
    assert result["total_nodes"] == len(raw["nodes"])
    assert result["total_edges"] == len(raw["edges"])
    company = next(n for n in result["nodes"] if n["kind"] == "company")
    report = next(n for n in result["nodes"] if n["kind"] == "report")
    assert report["pin"] == pin
    assert result["edges"] == [dict(source=company["id"], target=report["id"], relation="contains")]
    assert cloud(client, scope="company", company=company["company"])["total"] == 1
    hits = cloud(client, scope="search", q="doanh thu thuan", **pin)
    assert hits["nodes"][0]["id"] in {n["node_id"] for n in raw["nodes"]}
    assert hits["nodes"][0]["pin"] == pin


def test_repeated_values_and_exact_citation_identity(graph):
    client, pin, raw, run = graph
    params = dict(scope="evidence", run=run, citation=1, **pin)
    result = cloud(client, **params)
    assert result["run"]["reading"] is None
    assert "source_value" not in result["run"]["result"]["citations"][0]
    mapping = result["citation_map"]
    assert set(mapping) == {"0", "1", "5"} and mapping["0"] != mapping["1"]
    assert result["selected"] == mapping["1"]
    row = cloud(client, **(params | dict(citation=5)))
    assert row["selected"] == mapping["5"]
    detail = next(n["detail"] for n in row["nodes"] if n["id"] == row["selected"])
    assert detail["pointer"] == "/blocks/0/table/rows/0/0"
    assert detail["row"] == ["Doanh thu thuần", "42", "42"]
    assert client.get("/api/cloud", params=params | dict(citation=6)).status_code == 409
    source = next(n for n in result["nodes"] if n["id"] == mapping["1"])
    assert source["detail"]["pointer"] == "/blocks/0/table/rows/0/2"
    assert source["detail"]["value"] == "42"
    assert source["detail"]["cell_nodes"][1:] == [mapping["0"], mapping["1"]]
    for override in [
        dict(snapshot_id="other"),
        dict(citation=2),
        dict(document=str(uuid4()), attempt=str(uuid4())),
    ]:
        assert client.get("/api/cloud", params=params | override).status_code in (404, 409)


def test_window_and_stale_cache(graph, tmp_path):
    client, pin, raw, _ = graph
    params = dict(scope="report", limit=1, **pin)
    result = cloud(client, **params)
    assert result["truncated"] and result["next"] == 1
    assert result["pages"] == [1]
    table = next(n for n in result["nodes"] if n["kind"] == "table")
    response = cloud(client, scope="evidence", node=table["id"], limit=3, edge_limit=1, **pin)
    assert len(response["nodes"]) == 3 and len(response["edges"]) == 1
    assert response["truncated"]
    assert all(
        any(all(e[k] == edge[k] for k in ("source", "target", "relation")) for e in raw["edges"])
        for edge in response["edges"]
    )
    (tmp_path / "corpus" / pin["filing"] / "graph.json").write_text("{}", encoding="utf8")
    assert client.get("/api/cloud", params=params).status_code == 409


def test_reprocessing_hides_stale_pins_but_keeps_exact_history(graph, tmp_path):
    from shutil import copytree

    client, pin, _, run = graph
    local = tmp_path / "documents-store"
    document, attempt = str(uuid4()), str(uuid4())
    directory = local / "documents" / document
    directory.mkdir()
    row = dict(
        id=document,
        filename="Same.pdf",
        metadata=dict(confirmed=True),
        latest_result=dict(attempt_id=attempt),
        state="completed",
        _attempts={attempt: dict(job=dict(state="completed"))},
    )
    atomic_json(directory / "document.json", row)
    snapshot = local / "eo" / document / attempt
    snapshot.mkdir(parents=True)
    for key in ("pages", "corpus"):
        copytree(tmp_path / key, snapshot / key)
    atomic_json(snapshot / "metadata.json", json.loads((tmp_path / "metadata.json").read_bytes()))
    result = cloud(client, scope="universe")
    assert result["total"] == 2 and result["snapshots"] == 1
    saved = dict(pin, document=document, attempt=attempt)
    assert (
        client.get("/api/cloud", params=dict(scope="evidence", run=run, **saved)).status_code == 409
    )
    atomic_json(directory / "document.json", dict(row, state="processing", latest_result=None))
    assert (
        client.get(
            "/api/cloud", params=dict(scope="universe", version=result["version"])
        ).status_code
        == 409
    )
    newer = cloud(client, scope="universe")
    assert newer["total"] == 1 and newer["pending"][0]["status"] == "processing"
    assert cloud(client, scope="report", **saved)["report"]["pin"] == saved
    hits = cloud(client, scope="search", q="doanh thu thuan", **saved)
    assert hits["nodes"] and hits["nodes"][0]["pin"] == saved
    directory.rename(directory.with_name("removed"))
    assert client.get("/api/cloud", params=dict(scope="report", **saved)).status_code in (404, 409)
    assert not cloud(client, scope="universe")["pending"]


def test_library_search_is_incremental_and_respects_removal(graph, tmp_path):
    client, pin, raw, _ = graph
    deadline = monotonic() + 5
    while cloud(client, scope="universe")["indexing"] and monotonic() < deadline:
        sleep(0.05)
    result = cloud(client, scope="search", q="thong tin")
    assert result["nodes"][0]["kind"] == "text"
    revision = result["version"]
    (tmp_path / "corpus" / pin["filing"] / "graph.json").write_text("{}", encoding="utf8")
    changed = cloud(client, scope="search", q="thong tin")
    assert changed["version"] != revision and not changed["nodes"]


def test_fact_group_pages_exact_ids_and_filters(graph):
    client, pin, raw, _ = graph
    expected = {n["node_id"] for n in raw["nodes"] if n["kind"] == "source_fact"}
    assert len(expected) == 2
    query = dict(scope="search", kind="source_fact", limit=1, **pin)
    first = cloud(client, section="B02", page=1, **query)
    assert first["total"] == 2 and first["next"] == 1
    second = cloud(client, cursor=first["next"], **query)
    items = [*first["nodes"], *second["nodes"]]
    assert {n["id"] for n in items} == expected
    assert all(n["pin"] == pin and n["section"] == "B02" for n in items)
    assert not cloud(client, page=2, **query)["nodes"]
    assert not cloud(client, section="B01", **query)["nodes"]
    assert cloud(client, q="doanh thu thuan", **query)["total"] == 2
