"""Transcribed page to the existing refined JSON projection used by M2 and EF-EG.

The provider supplies only visible strings and their grouping. Identity, selectors,
geometry and numeric normalization stay local. No implied cross-page headers.
"""

import io
import re
import unicodedata
from collections import Counter
from statistics import median
from typing import Literal

from PIL import Image
from pydantic import BaseModel, ConfigDict

from ..accounting.automated_extraction import parse_vietnamese_number


class PageBlock(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)
    kind: Literal["paragraph", "heading", "table"]
    text: str
    columns: list[str]
    rows: list[list[str]]
    uncertain: bool


class PageOutput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)
    blocks: list[PageBlock]
    complete: bool


def _check_table(block, warnings):
    """Reject shape loss. Report suspect content without realigning or filling cells."""
    if not block.rows or len(block.columns) < 2:
        raise ValueError("missing_rows_or_columns")
    if any(len(row) != len(block.columns) for row in block.rows):
        raise ValueError("inconsistent_column_count")
    if any(not any(c.strip() for c in row) for row in block.rows):
        raise ValueError("missing_row")
    if not any(c.strip() for c in block.columns) or re.search(r"tiếp theo", block.text, re.I):
        warnings.add("table_continuation")
    headers = [" ".join(c.casefold().split()) for c in block.columns]
    periods = [
        h for h in headers if re.search(r"\b(?:20\d\d|năm nay|năm trước|đầu kỳ|cuối kỳ)\b", h)
    ]
    if len(set(periods)) < len(periods):
        warnings.add("period_conflict")
    if len({tuple(row) for row in block.rows}) < len(block.rows):
        warnings.add("repeated_row")
    for row in block.rows:
        for cell in row:
            value = cell.strip()
            if (
                re.fullmatch(r"[-−+()\s.,\d]+", value)
                and any(c.isdigit() for c in value)
                and parse_vietnamese_number(value) is None
            ):
                warnings.add("malformed_number" if "," not in value else "ambiguous_number")


def _runs(projection, gap=1):
    """Non-empty runs in the horizontal or vertical projection of printed ink."""
    start = end = None
    for i, ink in enumerate(projection):
        if ink:
            if end is not None and i - end >= gap:
                yield start, end
                start = None
            if start is None:
                start = i
            end = i + 1
    if start is not None:
        yield start, end


def _ink_columns(mask, count):
    """Look for right-aligned runs without fixed page margins or table position."""
    width, height = mask.size
    words = set()
    # Overlapping strips separate baselines even with stamps in a different column.
    for x in range(0, width - width // 5 + 1, max(1, width // 16)):
        projection = mask.crop((x, 0, x + width // 5, height)).getprojection()[1]
        for y, end in _runs(projection):
            if not width * 0.006 <= end - y <= width * 0.022:
                continue
            line = mask.crop((0, y, width, end))
            for left, right in _runs(line.getprojection()[0], max(3, round((end - y) * 0.5))):
                if 2.2 * (end - y) < right - left < width * 0.24:
                    _, top, _, bottom = line.crop((left, 0, right, end - y)).getbbox()
                    words.add((left, y + top, right, y + bottom))
    tolerance = max(2, width // 200)
    edges = Counter(round(box[2] / tolerance) for box in words)
    ordered = sorted(words, key=lambda box: (box[1], box[0], -box[3], box[2]))
    for edge, size in edges.items():
        if size < count // 2:
            continue
        rows = []
        for box in ordered:
            if abs(box[2] - edge * tolerance) > tolerance:
                continue
            if rows and rows[-1][3] > box[1]:
                if box[0] < rows[-1][0] or (box[0] == rows[-1][0] and box[3] > rows[-1][3]):
                    rows[-1] = box
            else:
                rows.append(box)
        if len(rows) >= count:
            yield rows


def _scan_cells(blocks, image_png, geometry):
    """Geometry only, never an OCR correction or verification of a digit.

    Require a single table, two complete amount columns, sufficiently varied widths,
    one unique match for both sequences and aligned baselines across the whole grid.
    """
    tables = [(i, b["table"]) for i, b in enumerate(blocks) if b["type"] == "table"]
    if len(tables) != 1:
        return {}
    bi, table = tables[0]
    indices, lengths = [], []
    for ri, row in enumerate(table["rows"]):
        cells = [v.strip() for v in row[-2:]]
        if all(v in {"", "-", "–", "—"} for v in cells):
            continue
        if any(parse_vietnamese_number(v) is None for v in cells):
            return {}
        indices.append(ri)
        lengths.append([sum(1 if c.isdigit() else 0.5 for c in value) for value in cells])
    n = len(indices)
    if n < 6 or any(max(col) - min(col) < 2 for col in zip(*lengths, strict=True)):
        return {}
    with Image.open(io.BytesIO(image_png), formats=["PNG"]) as image:
        if image.size != (geometry["width"], geometry["height"]):
            raise ValueError("render_size_mismatch")
        image.thumbnail((1280, 1800))
        mask = image.convert("L").point(lambda v: 255 if v < 145 else 0)
    candidates = [set(), set()]
    for column in _ink_columns(mask, n):
        for start in range(len(column) - n + 1):
            run = tuple(column[start : start + n])
            widths = [b[2] - b[0] for b in run]
            for ci in range(2):
                digit = median(w / lengths[i][ci] for i, w in enumerate(widths))
                if all(abs(w / digit - lengths[i][ci]) < 0.85 for i, w in enumerate(widths)):
                    candidates[ci].add(run)
    matches = [
        (left, right)
        for left in candidates[0]
        for right in candidates[1]
        if max(b[2] for b in left) < min(b[0] for b in right)
        and all(abs(a[1] - b[1]) < (a[3] - a[1]) / 2 for a, b in zip(left, right, strict=True))
    ]
    if len(matches) != 1:
        return {}
    return {
        f"/blocks/{bi}/table/rows/{indices[i]}/{ci}": [
            x / mask.size[k % 2] for k, x in enumerate(box)
        ]
        for ci, column in enumerate(matches[0], start=len(table["columns"]) - 2)
        for i, box in enumerate(column)
    }


def refined_page(
    output: dict | PageOutput,
    *,
    document_id: str,
    page: int,
    model: str,
    prompt_version: str,
    inspection: dict,
    statement_type: str | None = None,
    image_png: bytes | None = None,
) -> dict:
    """Only an independently confirmed blank may have no blocks."""
    result = PageOutput.model_validate(output)
    if type(page) is not int or page < 1 or inspection.get("page", page) != page:
        raise ValueError("page_identity_mismatch")
    if not result.complete:
        raise ValueError("truncated_output")
    route = inspection["route"]
    if not result.blocks and route != "blank":
        raise ValueError("unexpected_empty_page")
    if route == "blank" and result.blocks:
        raise ValueError("blank_page_conflict")
    if route == "native" and result.model_dump() != inspection["output"]:
        raise ValueError("native_content_mismatch")

    blocks, lines, tables, warnings = [], [], set(), set()
    for block in result.blocks:
        if block.uncertain:
            raise ValueError("uncertain_block")
        if block.text:
            lines.append(block.text)
        if block.kind != "table":
            if not block.text.strip() or block.columns or block.rows:
                raise ValueError("invalid_text_block")
            blocks.append(dict(type=block.kind, text=block.text, uncertain=False))
            continue

        _check_table(block, warnings)
        key = tuple(tuple(c.strip() for c in row) for row in [block.columns, *block.rows])
        if key in tables:
            raise ValueError("duplicate_table")
        tables.add(key)
        lines.extend("\t".join(row) for row in [block.columns, *block.rows])
        table = dict(title=block.text, columns=block.columns, rows=block.rows)
        blocks.append(dict(type="table", table=table, uncertain=False))

    raw_text = inspection["raw_text"] if route == "native" else "\n".join(lines)
    # Keep true bilingual text intact. Only a script switch within one word is suspect.
    for word in re.findall(r"[^\W\d_]+", raw_text):
        scripts = {unicodedata.name(c, "").partition(" ")[0] for c in word}
        if {"LATIN", "CYRILLIC"} <= scripts:
            warnings.add("mixed_script")
            break
    if tables and not re.search(r"\b(?:vn[đd]|đồng|usd|eur)\b", raw_text, re.I):
        warnings.add("missing_unit")
    if statement_type in {"B01", "B02", "B03"} and not tables:
        warnings.add("missing_statement_table")
    coordinates = inspection["coordinates"] if route == "native" else {}
    if route == "vision" and tables and image_png:
        coordinates = _scan_cells(blocks, image_png, inspection["geometry"])
    return dict(
        document_id=document_id,
        page=page,
        model=model,
        prompt_version=prompt_version,
        statement_type=statement_type,
        status="accepted",
        warnings=sorted(warnings),
        raw_text=raw_text,
        blocks=blocks,
        geometry=dict(
            inspection["geometry"],
            coordinate_method="pdf_text"
            if route == "native"
            else "scan_layout"
            if coordinates
            else "page",
        ),
        coordinates=coordinates,
    )
