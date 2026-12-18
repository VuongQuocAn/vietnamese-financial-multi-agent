"""Page evidence must survive M2 import without moving or fabricating any figures."""

import io
import json

import pytest
from PIL import Image, ImageDraw, ImageFont


def project(blocks, complete=True, **kwargs):
    from vietnamese_financial_multi_agent.document_processing.page_evidence import refined_page

    return refined_page(
        {"blocks": blocks, "complete": complete},
        document_id="ABC_2025",
        page=1,
        model="test",
        prompt_version="test-v1",
        inspection={
            "route": "vision",
            "geometry": {"width": 1000, "height": 1300},
            "coordinates": {},
        },
        statement_type="B02",
        **kwargs,
    )


def table(rows):
    return dict(
        kind="table",
        text="",
        columns=["Chỉ tiêu", "Mã số", "Năm 2025", "Năm 2024"],
        rows=rows,
        uncertain=False,
    )


def test_m2_preserves_zeros_dashes_negative_and_empty_cells(tmp_path):
    from vietnamese_financial_multi_agent.evidence.refined_import import import_refined_document

    title = dict(
        kind="heading",
        text="BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH\nĐơn vị tính: VND",
        columns=[],
        rows=[],
        uncertain=False,
    )
    rows = [["Doanh thu bán hàng", "01", "(12.345)", "0"], ["Chi phí", "03", "-", ""]]
    page = project([title, table(rows)])
    assert page["blocks"][1]["table"]["rows"] == rows
    assert page["coordinates"] == {}
    assert "(12.345)" in page["raw_text"]
    directory = tmp_path / "ABC" / "2025"
    directory.mkdir(parents=True)
    (directory / "page_0001.json").write_text(json.dumps(page), encoding="utf-8")
    _, facts, _, _ = import_refined_document(tmp_path, "ABC_2025")
    assert len(facts) >= 2
    assert facts[0].source_metadata["json_pointer"] == "/blocks/1/table/rows/0/2"
    assert str(facts[0].value.normalized_value) == "-12345"
    assert str(facts[1].value.normalized_value) == "0"
    assert not any(f.value.normalized_value is not None for f in facts[2:])


def test_truncated_ragged_duplicate_or_uncertain_outputs_are_not_accepted():
    row = ["Chi phí", "03", "-", ""]
    block = table([row])
    for blocks, complete in (
        ([block], False),
        ([], True),
        ([table([row[:-1]])], True),
        ([table([])], True),
        ([block, block], True),
        ([{**block, "uncertain": True}], True),
        ([table([["", "", "", ""]])], True),
    ):
        with pytest.raises(ValueError):
            project(blocks, complete)


def test_ambiguous_structure_and_numbers_preserve_text_and_emit_quality_warnings():
    block = table([["Chi phí", "03", "1.2.45", "2,3"]])
    block["text"] = "Đơn vị tính:"
    block["columns"] = ["Chỉ tiêu", "Mã số", "Năm 2025", "Năm 2025"]
    page = project([block])
    assert {"missing_unit", "period_conflict", "malformed_number"} <= set(page["warnings"])
    assert page["blocks"][0]["table"]["rows"][0][2:] == ["1.2.45", "2,3"]


def test_cross_script_token_is_flagged_without_rewriting_original():
    label = "A\u0421ME"
    item = table([[label, "01", "3.400", "0"]])
    page = project([item])
    assert "mixed_script" in page["warnings"]
    assert page["blocks"][0]["table"]["rows"][0] == [label, "01", "3.400", "0"]
    assert "mixed_script" not in project([table([["ACME Москва", "01", "3.400", "0"]])])["warnings"]


def test_scan_anchors_require_unique_paired_rows_and_column_widths():
    amounts = [
        "123.456.789",
        "12.345",
        "123.456.789",
        "12.345.678.900",
        "2.345.678",
        "45.678",
        "234.567",
        "3.456.789.000",
    ]
    rows = [
        [f"Label {i}", str(i), a, b]
        for i, (a, b) in enumerate(zip(amounts, reversed(amounts), strict=True))
    ]
    image = Image.new("L", (1000, 1300), 255)
    draw = ImageDraw.Draw(image)
    for ri, row in enumerate(rows):
        for x, text in zip((600, 820), row[2:], strict=True):
            draw.text(
                (x, 150 + ri * 31), text, fill=0, font=ImageFont.load_default(size=16), anchor="rt"
            )
    png = io.BytesIO()
    image.save(png, format="PNG")
    page = project([table(rows)], image_png=png.getvalue())
    coords = page["coordinates"]
    assert page["geometry"]["coordinate_method"] == "scan_layout"
    assert len(coords) == 16
    assert coords["/blocks/0/table/rows/0/2"][2] == pytest.approx(0.6, abs=0.004)
    assert coords["/blocks/0/table/rows/2/2"][1] == pytest.approx(212 / 1300, abs=0.004)
    assert project([table(rows[:2] + rows[3:])], image_png=png.getvalue())["coordinates"] == {}
    assert project([table(rows)], image_png=None)["coordinates"] == {}


def test_ordinal_repair_requires_consistent_code_and_preserves_amount_cells():
    rows = [
        ["I.", "Nhóm", "", ""],
        ["1.", "Tiền", "01", "(1.200)", "-"],
        ["2.", "Hàng", "02", "0", ""],
        ["", "Cộng", "10", "(1.200)", ""],
    ]
    result = project([table(rows)])
    assert result["blocks"][0]["table"]["rows"] == [
        ["I. Nhóm", "", "", ""],
        ["1. Tiền", "01", "(1.200)", "-"],
        ["2. Hàng", "02", "0", ""],
        ["Cộng", "10", "(1.200)", ""],
    ]
    assert "joined_ordinals" in result["warnings"]
    rows[2][0] = "3.000"
    with pytest.raises(ValueError, match="inconsistent_column_count"):
        project([table(rows)])


def test_numbered_prose_requires_scan_support_and_rejects_column_gaps():
    blocks = [dict(kind="heading", text="Mẫu số B02-DN", columns=[], rows=[], uncertain=False)]
    for i in range(3):
        blocks.append(dict(blocks[0], text=f"1.{i}. Chính sách"))
        blocks.append(dict(blocks[0], kind="paragraph", text="Nội dung giải thích. " * 9))
    assert "missing_statement_table" in project(blocks)["warnings"]
    image = Image.new("L", (1000, 1300), 255)
    draw = ImageDraw.Draw(image)
    for y in range(300, 900, 30):
        draw.text((110, y), "word " * 25, font=ImageFont.load_default(size=15), fill=0)

    def check():
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        return project(blocks, image_png=buf.getvalue())

    assert "prose_with_form" in check()["warnings"]
    draw.rectangle((500, 300, 700, 900), fill=255)
    assert "missing_statement_table" in check()["warnings"]
