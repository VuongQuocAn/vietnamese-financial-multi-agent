"""Conservative page routing. PDFium is serialized, PNG compression is not."""

import io
import math
import re
import unicodedata
from contextlib import closing, contextmanager
from ctypes import c_float, c_int, c_uint
from itertools import groupby
from pathlib import Path

import pypdfium2 as pdfium
import pypdfium2.raw as pdf

from .metadata_preflight import PDF_LOCK


class _NeedsVision(Exception):
    """The text layer cannot stand on its own as evidence."""


@contextmanager
def _open(path, number, dpi):
    if type(number) is not int or number < 1 or type(dpi) is not int or not 72 <= dpi <= 300:
        raise ValueError("invalid_page_or_dpi")
    with PDF_LOCK, pdfium.PdfDocument(path) as doc:
        if number > len(doc):
            raise ValueError("page_out_of_range")
        with closing(doc[number - 1]) as page:
            width, height = (math.ceil(v * (dpi / 72)) for v in page.get_size())
            if min(width, height) <= 0 or max(width, height) > 8192 or width * height > 24_000_000:
                raise ValueError("unsupported_render_dimensions")
            yield (
                page,
                dict(
                    width=width,
                    height=height,
                    dpi=dpi,
                    rotation=page.get_rotation(),
                    cropbox=list(page.get_cropbox()),
                    mediabox=list(page.get_mediabox()),
                    viewport=list(page.get_bbox()),
                ),
            )


def render_page(path: Path, number: int, dpi=200, *, rotation=0) -> bytes:
    """One upright display frame, including the source PDF's intrinsic rotation."""
    with _open(path, number, dpi) as (page, _):
        with closing(page.render(scale=dpi / 72, rotation=rotation, draw_annots=True)) as bitmap:
            with bitmap.to_pil() as image:
                detached = image.copy()
    with detached, io.BytesIO() as buffer:
        detached.save(buffer, format="PNG", compress_level=2)
        return buffer.getvalue()


def _bounds(boxes):
    return [
        op(axis) for op, axis in zip((min, min, max, max), zip(*boxes, strict=True), strict=True)
    ]


def _display(box, geometry):
    """Glyph coordinates in PDF points -> normalized top-left PDF.js display frame."""
    left, bottom, right, top = geometry["viewport"]
    x0, y0, x1, y1 = box
    x0, x1 = (x0 - left) / (right - left), (x1 - left) / (right - left)
    y0, y1 = (top - y1) / (top - bottom), (top - y0) / (top - bottom)
    for _ in range(geometry["rotation"] // 90):
        x0, y0, x1, y1 = 1 - y1, x0, 1 - y0, x1
    if not (0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1):
        raise _NeedsVision("clipped_text")
    return [x0, y0, x1, y1]


def _check_objects(page):
    if pdf.FPDFPage_GetAnnotCount(page):
        raise _NeedsVision("annotated_page")
    seen = set()
    for obj in page.get_objects():
        if obj.type == pdf.FPDF_PAGEOBJ_IMAGE:
            raise _NeedsVision("mixed_image_and_text")
        if obj.type in (pdf.FPDF_PAGEOBJ_TEXT, pdf.FPDF_PAGEOBJ_PATH):
            # PDFium can merge duplicate glyphs before get_textpage() exposes them.
            edges = [c_float() for _ in range(4)]
            if not pdf.FPDFPageObj_GetBounds(obj, *edges):
                raise _NeedsVision("missing_bounds")
            bounds = tuple(v.value for v in edges)
            if obj.type == pdf.FPDF_PAGEOBJ_PATH:
                # A filled shape can hide text or supply a figure as vector outlines.
                # Thin vector rules and table borders alone do not invalidate text.
                fill, stroke, width = c_int(), c_int(), c_float()
                if not pdf.FPDFPath_GetDrawMode(obj, fill, stroke):
                    raise _NeedsVision("unknown_drawing_mode")
                if fill.value and min(bounds[2] - bounds[0], bounds[3] - bounds[1]) > 4:
                    raise _NeedsVision("filled_vector_graphics")
                if stroke.value and (
                    not pdf.FPDFPageObj_GetStrokeWidth(obj, width) or width.value > 2
                ):
                    raise _NeedsVision("occluding_stroke")
                continue
            if bounds in seen:
                raise _NeedsVision("duplicate_text")
            seen.add(bounds)
            mode = pdf.FPDFTextObj_GetTextRenderMode(obj)
            if mode not in (pdf.FPDF_TEXTRENDERMODE_FILL, pdf.FPDF_TEXTRENDERMODE_FILL_STROKE):
                raise _NeedsVision("invisible_or_clipped_text")
            r, g, b, a = (c_uint() for _ in range(4))
            if (
                not pdf.FPDFPageObj_GetFillColor(obj, r, g, b, a)
                or a.value < 128
                or min(r.value, g.value, b.value) > 235
            ):
                raise _NeedsVision("low_contrast_text")


def _spans(textpage, text):
    """Use glyph gaps, not whitespace alone, to separate columns."""
    chars, boxes, spans = [], [], []
    seen = set()

    def flush():
        if boxes:
            spans.append(("".join(chars).strip(), _bounds(boxes)))
        chars.clear()
        boxes.clear()

    for i, char in enumerate(text):
        if char in "\r\n":
            flush()
            continue
        if char.isspace():
            chars.append(char)
            continue
        if char == "\ufffd" or unicodedata.category(char).startswith("C"):
            raise _NeedsVision("invalid_unicode")
        if abs(pdf.FPDFText_GetCharAngle(textpage, i)) > 0.02:
            raise _NeedsVision("rotated_text")
        box = textpage.get_charbox(i)
        if box in seen:
            raise _NeedsVision("duplicate_text")
        seen.add(box)
        if boxes:
            gap = box[0] - boxes[-1][2]
            if gap > 1.25 * pdf.FPDFText_GetFontSize(textpage, i):
                flush()
            elif box[0] < boxes[-1][0] - 1:
                raise _NeedsVision("ambiguous_reading_order")
        chars.append(char)
        boxes.append(box)
    flush()
    return spans


def _rows(spans):
    """Reassemble PDF text runs on the same baseline, independent of content stream order."""
    rows = []
    for span in sorted(spans, key=lambda s: -(s[1][1] + s[1][3])):
        box = span[1]
        if rows:
            prev = rows[-1][0][1]
            if abs((prev[1] + prev[3] - box[1] - box[3]) / 2) <= max(2, (prev[3] - prev[1]) / 2):
                rows[-1].append(span)
                continue
        rows.append([span])
    for row in rows:
        row.sort(key=lambda s: s[1][0])
        if any(a[1][2] >= b[1][0] for a, b in zip(row, row[1:], strict=False)):
            raise _NeedsVision("overlapping_spans")
    return rows


def _projection(spans, geometry):
    """Accept only complete, separated grids with a visible header and aligned body."""
    blocks, coordinates = [], {}
    for is_grid, group in groupby(_rows(spans), key=lambda r: len(r) > 1):
        rows = list(group)
        if not is_grid:
            for [(text, box)] in rows:
                if len(re.findall(r"\d[.,]\d{3}\b", text)) > 1:
                    raise _NeedsVision("dense_numbers")
                coordinates[f"/blocks/{len(blocks)}/text"] = _display(box, geometry)
                blocks.append(
                    dict(kind="paragraph", text=text, columns=[], rows=[], uncertain=False)
                )
            continue

        header = [label for label, _ in rows[0]]
        if (
            len(rows) < 3
            or not any(c.isalpha() for c in header[0])
            or not any(re.search(r"\b20\d\d\b|năm|kỳ", h, re.I) for h in header[1:])
            or any(len(row) != len(header) for row in rows)
        ):
            raise _NeedsVision("complex_table")
        previous_right = -math.inf
        for column in zip(*rows, strict=True):
            lefts = [box[0] for _, box in column]
            rights = [box[2] for _, box in column]
            if (
                min(lefts) < previous_right
                or min(max(lefts) - min(lefts), max(rights) - min(rights)) > 6
            ):
                raise _NeedsVision("unaligned_columns")
            previous_right = max(rights)
        pointer = f"/blocks/{len(blocks)}/table"
        coordinates[pointer] = _display(_bounds([b for row in rows for _, b in row]), geometry)
        for ri, row in enumerate(rows):
            base = f"{pointer}/rows/{ri - 1}" if ri else f"{pointer}/columns"
            if ri:
                coordinates[base] = _display(_bounds([box for _, box in row]), geometry)
            for ci, (_, box) in enumerate(row):
                coordinates[f"{base}/{ci}"] = _display(box, geometry)
        body = [[s for s, _ in row] for row in rows[1:]]
        blocks.append(dict(kind="table", text="", columns=header, rows=body, uncertain=False))
    return dict(blocks=blocks, complete=True), coordinates


def inspect_page(path: Path, number: int, dpi=200) -> dict:
    """One-based inventory. Never send a partial native extraction to the graph."""
    with _open(path, number, dpi) as (page, geometry), closing(page.get_textpage()) as textpage:
        info = dict(page=number, geometry=geometry, raw_text="", output=None, coordinates={})
        try:
            count = textpage.count_chars()
            if count > 30000:
                raise _NeedsVision("dense_text")
            raw = "".join(chr(pdf.FPDFText_GetUnicode(textpage, i)) for i in range(count))
            if not raw.strip():
                with closing(page.render(scale=0.65, grayscale=True, draw_annots=True)) as bitmap:
                    with bitmap.to_pil() as image:
                        if image.getextrema()[0] == 255:
                            info["output"] = dict(blocks=[], complete=True)
                            return dict(info, route="blank", reason="white_render")
                raise _NeedsVision("no_text_layer")
            _check_objects(page)
            if sum(c.isalpha() for c in raw) < 10 or re.search(
                r"Ã[\x80-\xbf]|á»|áº|\(cid:\d+\)", raw
            ):
                raise _NeedsVision("unreliable_text_layer")
            spans = _spans(textpage, raw)
            info["output"], info["coordinates"] = _projection(spans, geometry)
            info["raw_text"] = raw
            return dict(info, route="native", reason="aligned_text_layer")
        except _NeedsVision as exc:
            return dict(info, route="vision", reason=str(exc))
