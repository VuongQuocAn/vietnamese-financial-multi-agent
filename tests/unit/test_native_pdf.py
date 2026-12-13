"""Generated fixtures check coordinates, routing and omissions without a provider."""

import io

import pytest
from PIL import Image


def sample_pdf(tmp_path, content, rotation=0, annotation=""):
    """Minimal vector PDF in points. Crop x=20..520, y=30..730."""
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 580 770] /CropBox [20 30 520 730] "
        f"/Rotate {rotation} {annotation} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
    ]
    data = "%PDF-1.4\n"
    xref = "xref\n0 6\n0000000000 65535 f \n"
    for i, obj in enumerate(objects, 1):
        xref += f"{len(data):010d} 00000 n \n"
        data += f"{i} 0 obj\n{obj}\nendobj\n"
    path = tmp_path / "input.pdf"
    path.write_bytes(
        f"{data}{xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{len(data)}\n%%EOF".encode()
    )
    return path


def test_native_table_keeps_distinct_anchors_for_repeated_values(tmp_path):
    from vietnamese_financial_multi_agent.document_processing.native_pdf import inspect_page

    rows = [("Account", "2025", "2024"), ("Cash", "12.000", "12.000"), ("Debt", "-", "0")]
    source = "BT /F1 12 Tf 50 670 Td (Financial statement in VND) Tj ET\n"
    for i, row in enumerate(rows):
        for x, label in zip((50, 260, 380), row, strict=True):
            source += f"BT /F1 12 Tf {x} {600 - i * 20} Td ({label}) Tj ET\n"
    page = inspect_page(sample_pdf(tmp_path, source), 1)
    assert page["route"] == "native"
    assert page["output"]["blocks"][1]["rows"] == [list(r) for r in rows[1:]]
    assert page["raw_text"].count("12.000") == 2
    cells = page["coordinates"]
    left = cells["/blocks/1/table/rows/0/1"]
    right = cells["/blocks/1/table/rows/0/2"]
    assert 0.47 < left[0] < left[2] < 0.62 < 0.71 < right[0] < right[2] < 0.85
    assert 0.19 < left[1] < left[3] < 0.23
    row = cells["/blocks/1/table/rows/0"]
    assert row[0] < left[0] and row[2] == right[2]


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_crop_and_rotation_match_rendered_ink(tmp_path, rotation):
    from vietnamese_financial_multi_agent.document_processing.native_pdf import (
        inspect_page,
        render_page,
    )

    path = sample_pdf(
        tmp_path,
        "BT /F1 12 Tf 55 644 Td (Report on operations for the fiscal year) Tj ET",
        rotation,
    )
    page = inspect_page(path, 1, dpi=144)
    assert page["route"] == "native"
    box = page["coordinates"]["/blocks/0/text"]
    with Image.open(io.BytesIO(render_page(path, 1, dpi=144))) as image:
        assert image.size == (page["geometry"]["width"], page["geometry"]["height"])
        ink = image.convert("L").point(lambda pixel: 255 - pixel).getbbox()
        projected = [v * image.size[i % 2] for i, v in enumerate(box)]
        assert projected == pytest.approx(ink, abs=3)


def test_blank_and_unreliable_layers_cannot_supply_evidence(tmp_path):
    from vietnamese_financial_multi_agent.document_processing.native_pdf import inspect_page

    blank = inspect_page(sample_pdf(tmp_path, ""), 1)
    assert blank["route"] == "blank"
    assert blank["output"]["blocks"] == []
    line = "BT /F1 12 Tf 52 610 Td (A financial statement for the year) Tj ET\n"
    for content in (
        "40 40 30 30 re f",
        "3 Tr " + line,
        line * 2,
        line + "1 1 1 rg " + line,
        line + "1 1 1 rg 40 600 300 30 re f",
    ):
        page = inspect_page(sample_pdf(tmp_path, content), 1)
        assert page["route"] == "vision"
        assert page["output"] is None
        assert page["coordinates"] == {}
    with pytest.raises(ValueError):
        inspect_page(sample_pdf(tmp_path, ""), 0)


def test_occluded_amount_never_becomes_native_evidence(tmp_path):
    from vietnamese_financial_multi_agent.document_processing.native_pdf import (
        inspect_page,
        render_page,
    )

    text = (
        "BT /F1 12 Tf 55 600 Td (Financial statement VND 2025) Tj ET\n"
        "BT /F1 12 Tf 55 560 Td (Assets 4200) Tj ET\n"
    )
    path = sample_pdf(tmp_path, text + "1 1 1 RG 20 w 50 564 m 220 564 l S\n")
    with Image.open(io.BytesIO(render_page(path, 1, 72))) as image:
        assert image.convert("L").crop((28, 150, 180, 185)).getextrema() == (255, 255)
    assert inspect_page(path, 1)["route"] == "vision"
    annotation = "/Annots [<< /Type /Annot /Subtype /Square /Rect [50 550 220 580] /IC [1 1 1] >>]"
    page = inspect_page(sample_pdf(tmp_path, text, annotation=annotation), 1)
    assert page["route"] == "vision" and page["output"] is None
