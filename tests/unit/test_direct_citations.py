from types import SimpleNamespace

import pytest
from vietnamese_financial_multi_agent.agents.eo_v2 import EvidenceObligationAgent, money_values


def source(
    key,
    text=None,
    *,
    label="Chi phí tài chính",
    year="2025",
    unit="VND",
    scale="1",
    filing="X",
    snapshot="v1",
    value="120000",
):
    citation = dict(
        id=key,
        filing=filing,
        document_id="doc",
        snapshot_id=snapshot,
        page=4,
        pointer=f"/blocks/{key[-1]}/text"
        if text is not None
        else f"/blocks/1/table/rows/{key[3]}/{key[5]}",
        source_value=text if text is not None else value,
    )
    item = dict(citation=citation)
    if text is None:
        if value in ("-", ""):
            item["operand_issue"] = "unresolved"
        else:
            item["operand"] = dict(
                label=label,
                period=year,
                column=f"Năm {year}",
                unit=unit,
                scale=scale,
                value=value,
                filing=filing,
                page=4,
                pointer=citation["pointer"],
            )
    return item


def agent(*items):
    a = EvidenceObligationAgent.__new__(EvidenceObligationAgent)
    refs = {s["citation"]["id"]: s for s in items}
    a.visible = set(refs)
    a.events = []
    a.route = "SH"
    a.source = refs.__getitem__
    a.obligations = {1: dict(needs=["Chi phí tài chính"], requirements=[dict(filings=["X"])])}
    a.workspace = SimpleNamespace(
        operand_choices=lambda visible: {
            k: v["operand"] for k, v in refs.items() if k in visible and "operand" in v
        }
    )
    return a


def claim(key="D1", value="120.000 đồng"):
    return dict(
        eo=1,
        kind="answer",
        sources=[key],
        answer=f"Chi phí tài chính năm 2025 là {value}.",
        expression="",
        operands=[],
        decimals=0,
        unit="VND",
    )


def test_visible_metric_and_column_not_value_choose_one_pin_before_verification():
    heading = source("D1", "5. CHI PHÍ TÀI CHÍNH")
    a = agent(
        heading,
        source("T1R1C1", label="Chi phí khác"),
        source("T1R2C1", year="2024"),
        source("T1R2C2"),
    )
    original = claim()
    bound = a.check_claim(original)
    assert original["sources"] == ["D1"]
    assert bound["claim"]["sources"] == ["T1R2C2"] and not bound["issue"]
    assert bound["sources"][0]["citation"] == bound["citations"][0]
    assert bound["citations"][0]["snapshot_id"] == "v1"
    a.visible.remove("T1R2C2")
    assert a.check_claim(claim())["issue"]


@pytest.mark.parametrize(
    "attrs",
    [
        dict(year="2024"),
        dict(label="Chi phí khác"),
        dict(filing="Y"),
        dict(unit="USD"),
        dict(scale="1000"),
        dict(value="-120000"),
        dict(snapshot="v2"),
    ],
)
def test_cannot_recover_from_incompatible_cell(attrs):
    a = agent(source("D1", "5. CHI PHÍ TÀI CHÍNH"), source("T1R2C2", **attrs))
    assert a.check_claim(claim())["issue"]


def test_ambiguous_rows_do_not_get_disambiguated_by_amount():
    a = agent(source("D1", "5. Chi phí"), source("T1R1C2"), source("T1R2C2", value="350"))
    assert a.check_claim(claim())["issue"]


def test_text_requires_support_and_can_cover_independent_claims():
    for raw in (
        "Chi phí tài chính năm 2024 là 120.000 đồng.",
        "Chi phí khác năm 2025 là 120.000 đồng.",
    ):
        assert agent(source("D1", raw)).check_claim(claim())["issue"]
    a = agent(source("D1", claim()["answer"] + " Thu nhập khác là 500 đồng."))
    assert not a.check_claim(claim())["issue"]
    second = dict(claim(), answer="Thu nhập khác là 500 đồng.")
    assert not a.check_claim(second)["issue"]


def test_scaled_and_signed_money_and_zero():
    assert money_values("(12.000 đồng), − 12.000 VND, (12.000) đồng, 0 đồng") == [
        -12000,
        -12000,
        -12000,
        0,
    ]
    assert money_values("**120 000** đồng, 0,12 triệu đồng") == [120000, 120000]
    a = agent(source("T1R2C2", scale="1000", value="120"))
    assert not a.check_claim(claim("T1R2C2", "120 nghìn đồng"))["issue"]
    for raw in ("-", "", "0"):
        bound = agent(source("T1R2C2", value=raw)).check_claim(claim("T1R2C2", "0 đồng"))
        assert bool(bound["issue"]) == (raw != "0")


def test_mh_cannot_replace_retained_cell_with_heading():
    a = agent(source("T1R2C2"))
    a.route = "MH"
    a.mh_sources = lambda refs: ([source("D1", "5. CHI PHÍ TÀI CHÍNH")], [])
    item = dict(claim=claim("T1R2C2"))
    assert a.checked_mh_sources(item, [1]) == ([], [1])
