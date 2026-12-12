"""Synthetic endpoint and release-contract checks. No model, PDF or financial evaluation."""

from copy import deepcopy
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
from vietnamese_financial_multi_agent.api.answer_reading import answer_reading
from vietnamese_financial_multi_agent.web_demo import create_app


def anchor(column, attempt="v1"):
    filing = "DOCABCDEF0123456789_2025"
    return dict(
        document_id="document",
        snapshot_id="snapshot",
        page=8,
        pointer=f"/blocks/6/table/rows/0/{column}",
        filing=filing,
        report=dict(document="d", attempt=attempt, filing=filing),
    )


def test_gets_keep_verified_values_and_exact_operand_links_without_presentation(tmp_path):
    current, base = anchor(3), anchor(4)

    def operand(ref, value, period):
        return dict(
            value=value,
            period=period,
            unit="VND",
            scale="1000",
            label="Chi phí",
            citation={k: v for k, v in ref.items() if k != "report"},
        )

    operands = dict(A=operand(current, "90.00", "2025"), B=operand(base, "100.00", "2024"))
    proofs = [
        dict(id="P1", eo=1, expression="A-B", operands=operands, display="-10.000 VND"),
        dict(id="P2", eo=2, expression="(A-B)/B*100", operands=operands, display="-10,00 %"),
    ]
    result = dict(
        status="complete",
        answer="-10.000 VND [2][1]\n-10,00 % [2][1]\nNguồn: [1] DOCABCDEF0123456789_2025",
        citations=[base, current],
        published_proofs=["P1", "P2"],
        calculator_proofs=[*proofs, dict(proofs[0], id="P3", display="rejected")],
        candidates=[dict(answer="rejected")],
        obligations=[
            dict(
                id=p["eo"],
                status="verified",
                verified_claims=[
                    dict(
                        answer=p["display"],
                        citations=[current, base],
                        proof=p["id"],
                        claim=dict(roles=[dict(code="B", purpose="Kỳ gốc")]),
                    )
                ],
            )
            for p in proofs
        ],
        document_resolution=dict(
            documents={
                base["filing"]: dict(
                    ticker="ABC",
                    fiscal_year=2025,
                    statement_scope="consolidated",
                    company_name="Công ty ABC",
                )
            }
        ),
    )
    row = dict(
        id=str(uuid4()), session=str(uuid4()), result=result, presentation=dict(state="fallback")
    )
    before = deepcopy(row)
    app = create_app(tmp_path, tmp_path)
    app.state.demo = SimpleNamespace(store=SimpleNamespace(run=lambda _: row, runs=lambda _: [row]))
    client = TestClient(app)
    once = client.get(f"/api/runs/{row['id']}").json()
    assert client.get(f"/api/sessions/{row['session']}/runs").json() == [once]
    view = once.pop("reading")
    assert once == row == before
    assert "rejected" not in str(view) and "DOCABC" not in str(view)
    assert [(s["name"], s["scope"]) for s in view["sources"]] == [("ABC 2025", "Hợp nhất")] * 2
    delta, rate = view["sections"]
    assert [delta["title"], rate["title"]] == ["Chênh lệch", "Tỷ lệ thay đổi"]
    for section, p in zip([delta, rate], proofs, strict=True):
        assert section["claims"] == [dict(answer=p["display"], citations=[2, 1])]
        (proof,) = section["proofs"]
        assert proof["expression"] == p["expression"] and proof["display"] == p["display"]
        for key, number in (("A", 2), ("B", 1)):
            op = proof["operands"][key]
            assert op["citation"] == number
            for field in ("period", "unit", "scale", "value"):
                assert op[field] == operands[key][field]
        assert proof["operands"]["B"]["role"] == "Kỳ gốc"


def test_hybrid_partial_never_publishes_open_output_or_rejected_proof():
    a, b = anchor(1), anchor(2)
    op = dict(value="45", unit="VND", citation=a, derived_from=dict(citations=[a, b]))
    proof = dict(eo="E", id="P", expression="N*2", operands={"N": op}, display="90 VND")
    item = dict(answer="90 VND", proof=proof, citations=[a, b])
    result = dict(
        status="partial",
        outputs=[
            dict(eo="E", status="verified", label="Khoản đã xác minh", verified=item),
            dict(
                eo="E", status="open", label="Lợi nhuận", reason="999", verified=dict(answer="999")
            ),
        ],
        calculator_proofs=[proof],
        published_proofs=["P"],
        citations=[a, b],
    )
    view = answer_reading(dict(result=result))
    first, pending = view["sections"]
    assert first["claims"] == [dict(answer="90 VND", citations=[1, 2])]
    assert first["proofs"][0]["operands"]["N"]["citations"] == [1, 2]
    assert pending["pending"] and pending["title"] == "Lợi nhuận" and not pending["claims"]
    assert view["limitation"] and "999" not in str(view)
    proof["operands"]["N"]["derived_from"]["citations"] = []
    incomplete = answer_reading(dict(result=result))["sections"][0]
    assert incomplete["claims"] == first["claims"] and not incomplete["proofs"]
    proof["operands"]["N"]["derived_from"]["citations"] = [a, b]
    result["published_proofs"] = []
    assert not answer_reading(dict(result=result))["sections"][0]["proofs"]
    result["status"] = "blocked"
    blocked = answer_reading(dict(result=result))
    assert blocked["limitation"] and not blocked["sections"] and not blocked["sources"]
    assert "999" not in str(blocked) and "Lợi nhuận" in blocked["limitation"]
    result["status"] = "technical_failure"
    assert answer_reading(dict(result=result)) is None


def test_attempt_collision_resolves_pinned_ref_but_not_ambiguous_anchor():
    first, second = anchor(3), anchor(3, "v2")
    plain = {k: v for k, v in first.items() if k != "report"}
    claims = [
        dict(answer="Bản sau", citations=[second]),
        dict(answer="Không rõ phiên", citations=[plain]),
    ]
    result = dict(
        status="complete",
        citations=[first, second],
        obligations=[dict(id=1, status="verified", verified_claims=claims)],
    )
    view = answer_reading(dict(result=result))
    assert [c["citations"] for c in view["sections"][0]["claims"]] == [[2], []]
    assert view["sources"][0]["name"] != view["sources"][1]["name"]
    assert view["limitation"]


def test_legacy_released_text_drops_catalogue_and_preserves_sign_and_units():
    report = "A_quite_long_filename_" * 8 + ".pdf"
    text = "Tỷ lệ [7,50 − 9,00] giảm 1,50 điểm phần trăm."
    result = dict(
        status="complete",
        report_filename=report,
        citations=[dict(anchor(3), source_value="DOCABCDEF0123456789_2025")],
        answer=f"{text} [1]\n-0,05 % [8]\nNguồn: [1] {report}, trang 8, B02",
    )
    view = answer_reading(dict(result=result))
    assert view["sections"][0]["claims"] == [
        dict(answer=text, citations=[1]),
        dict(answer="-0,05 %", citations=[]),
    ]
    assert "filename" not in str(view) and "DOCABC" not in str(view)
    assert view["sources"][0]["excerpt"] is None
