"""Build a read-only view from the final release, independent of the optional prose request."""

import re

from ..evidence.search import rank_search_candidates
from ..tools.eo_v2_evidence import citation_key

# These match transport fields, not financial concepts or the wording of the question.
_PRIVATE = re.compile(
    r"\b(?:DOC[0-9a-f]{6,}(?:_\d+)?|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|"
    r"(?=[0-9a-f]*[a-f])[0-9a-f]{24,}|(?:json:)?sha256:\S+|T\d+R\d+(?:C\d+)?)\b"
    r"|(?:[A-Z]:[\\/]|\\\\|/(?:home|users|tmp|var|mnt|blocks)/)\S+|[\w.-]+\.pdf\b",
    re.I,
)
_TAG = re.compile(r"\[(?:(?:T\d+(?:R\d+(?:C\d+)?)?|[DFP]\d+)(?:,\s*)?)+\]", re.I)
_TAIL = re.compile(r"(?:\s*\[\d+\])+\s*$")
_SCOPES = {"consolidated": "Hợp nhất", "separate": "Riêng lẻ"}


def _text(value):
    if not isinstance(value, str):
        return ""
    value = _TAG.sub("", value).strip()
    if value.startswith(("{", '[{"')) or _PRIVATE.search(value):
        return ""
    return value


def _claim(text):
    # Only the final serialization appends a catalogue. Preserve calculation
    # brackets, punctuation, decimal places, signs and units within the claim.
    body = text.partition("\nNguồn: [")[0].strip()
    return _text(_PRIVATE.sub("tài liệu", body))


def _legacy(result, refs):
    """Pre-ledger snapshots only retain the released lines and numbered catalogue."""
    claims = []
    body = result["answer"].partition("\nNguồn: [")[0]
    for line in body.partition("\nChưa đủ căn cứ cho phần sau:")[0].splitlines():
        if not line.strip() or line == "Trạng thái xác minh: một phần.":
            continue
        tail = _TAIL.search(line)
        numbers = []
        if tail:
            numbers = [int(n) for n in re.findall(r"\[(\d+)\]", tail[0])]
            line = line[: tail.start()]
        if text := _claim(line):
            claims.append(dict(answer=text, citations=[n for n in numbers if 1 <= n <= len(refs)]))
    return dict(id=1, title="Kết quả", claims=claims, proofs=[])


def _identity(ref):
    pin = ref.get("report") or {}
    return (
        ref["filing"],
        ref["document_id"],
        ref["snapshot_id"],
        pin.get("document"),
        pin.get("attempt"),
        pin.get("filing"),
    )


def _number(ref, refs):
    """Embedded legacy anchors predate report pins. Only accept a unique match."""
    matches = [
        i
        for i, other in enumerate(refs, 1)
        if citation_key(ref) == citation_key(other)
        and (other.get("report") or {}).get("filing", other["filing"]) == other["filing"]
        and ref["filing"] == other["filing"]
        and (not ref.get("report") or _identity(ref) == _identity(other))
        and (not ref.get("page_sha256") or ref["page_sha256"] == other.get("page_sha256"))
    ]
    return matches[0] if len(matches) == 1 else None


def _excerpt(value, claim):
    if not isinstance(value, str):
        return None
    lines = [s.strip() for s in value.splitlines() if s.strip()]
    if not lines:
        return None
    # Match the existing presentation's BM25 choice, without clipping a number
    # or opening a temporary search index for single-cell strings.
    ranked = (
        rank_search_candidates(dict(enumerate(lines)), [claim], top_k=1)
        if len(lines) > 1 and claim
        else []
    )
    return _text(lines[ranked[0] if ranked else 0]) or None


def _sources(result, details):
    refs = result.get("citations") or []
    docs = (result.get("document_resolution") or {}).get("documents") or {}
    unique = {_identity(c) for c in refs}
    names = {}
    sources = []
    for n, ref in enumerate(refs, 1):
        key = _identity(ref)
        src = details.get(n, {})
        doc = docs.get(ref["filing"]) or {}
        if any(doc.get(k, ref[k]) != ref[k] for k in ("document_id", "snapshot_id")):
            doc = {}
        year = str(doc.get("fiscal_year") or "")
        if not re.fullmatch(r"\d{4}", year):
            year = ""
        scope = _SCOPES.get(doc.get("source_scope") or src.get("scope")) or _SCOPES.get(
            doc.get("statement_scope")
        )
        ticker = _text(doc.get("ticker"))
        name = f"{ticker} {year}".strip() if ticker else ""
        if not name and len(unique) == 1:
            file = (result.get("report_filename") or "").removesuffix(".pdf")
            if len(file) <= 28 and not any(c in file for c in "/\\"):
                name = _text(file).replace("_", " ")
        if not name and re.fullmatch(r"[A-Za-z0-9]{2,8}_\d{4}", ref["filing"]):
            name = _text(ref["filing"]).replace("_", " ")
        if not name or len(name) > 28:
            name = f"Báo cáo {year}".strip()
        ids = names.setdefault(name, {})
        ids.setdefault(key, len(ids) + 1)
        sources.append(
            dict(
                number=n,
                name=name,
                company=_text(doc.get("company_name")) or _text(src.get("issuer")) or None,
                period=year or None,
                scope=scope,
                excerpt=_excerpt(ref.get("source_value"), src.get("answer")),
                **{k: _text(src.get(k)) or None for k in ("title", "column", "label")},
            )
        )
    for source, ref in zip(sources, refs, strict=True):
        ids = names[source["name"]]
        if len(ids) > 1:
            source["name"] += f" · {ids[_identity(ref)]}"
    return sources


def _proof(proof, item, refs, numbers, details):
    roles = {r["code"]: r.get("purpose") for r in item.get("claim", {}).get("roles", [])}
    operands = {}
    for name, op in proof.get("operands", {}).items():
        lineage = (
            op["derived_from"].get("citations") if op.get("derived_from") else [op.get("citation")]
        )
        if not lineage or not all(lineage) or op.get("value") is None:
            return None
        links = list(dict.fromkeys(_number(c, refs) for c in lineage))
        if not set(links).issubset(numbers):
            return None
        data = {k: _text(op.get(k)) or None for k in ("label", "column", "unit")}
        data["period"] = _text(str(op.get("period") or "")) or None
        data.update(
            value=str(op["value"]),
            scale=str(op.get("scale", "1")),
            role=_text(op.get("role") or roles.get(name)) or None,
            citation=links[0],
        )
        if op.get("derived_from"):
            data["citations"] = links
            if data["column"] == "derived":
                data["column"] = "Kết quả đã xác minh"
        else:
            details.setdefault(links[0], {}).update(
                {k: op[k] for k in ("label", "title", "column") if op.get(k)}
            )
        operands[name] = data
    if not operands or not proof.get("expression") or not _text(proof.get("display")):
        return None
    return dict(expression=proof["expression"], display=proof["display"], operands=operands)


def _heading(proof):
    # Identify the mathematical operation from its executed expression only.
    expr = "".join(proof["expression"].split())
    names = list(proof["operands"])
    if len(names) == 2:
        a, b = names
        if expr == f"({a}-{b})/{b}*100":
            return "Tỷ lệ thay đổi"
        if expr == f"{a}-{b}":
            return "Chênh lệch"
        if expr == f"{a}/{b}":
            return "Tỷ số"
    return "Kết quả phép tính"


def _groups(result):
    # Hybrid's output executor has one record per requested result. Older exports
    # may omit the EO's copy of these verified claims.
    if result.get("outputs"):
        for output in result["outputs"]:
            accepted = output.get("verified") if output["status"] == "verified" else None
            yield (
                output["eo"],
                _text(output.get("label")),
                [accepted] if accepted else [],
                not accepted,
            )
    else:
        for eo in result.get("obligations", []):
            needs = eo.get("needs") or []
            pending = eo.get("status", "verified") != "verified"
            label = (
                " · ".join(filter(None, map(_text, needs))) if len(needs) == 1 or pending else ""
            )
            yield eo["id"], label, eo.get("verified_claims", []), pending


def _reading(result):
    refs = result.get("citations") or []
    proofs = {
        p["id"]: p
        for p in result.get("calculator_proofs", [])
        if p["id"] in result.get("published_proofs", [])
    }
    details, sections = {}, []
    limited = False
    for eo, title, verified, pending in _groups(result):
        claims, steps = [], []
        for item in verified:
            numbers = list(dict.fromkeys(_number(c, refs) for c in item["citations"]))
            limited |= None in numbers
            numbers = [n for n in numbers if n]
            text = _claim(item["answer"])
            if not text:
                return None
            claims.append(dict(answer=text, citations=numbers))
            for number in numbers:
                details.setdefault(number, {}).setdefault("answer", text)
            for src in item.get("sources", []):
                n = _number(src["citation"], refs)
                if n not in numbers:
                    continue
                info = details[n]
                info.update(
                    {k: src[k] for k in ("title", "column", "issuer", "scope") if src.get(k)}
                )
                if src.get("row"):
                    info["label"] = src["row"][0]
            key = item.get("proof")
            if isinstance(key, dict):
                key = key.get("id")
            p = proofs.get(key)
            if p and p.get("eo") == eo:
                step = _proof(p, item, refs, numbers, details)
                if step:
                    steps.append(step)
                    if not result.get("outputs"):
                        title = _heading(step)
                else:
                    limited = True
            elif key:
                limited = True
        if claims or pending:
            missing = (
                "Chưa xác minh đủ các ý trong phần này."
                if claims
                else "Chưa đủ bằng chứng cho phần này."
            )
            sections.append(
                dict(
                    id=eo,
                    title=title or "Kết quả",
                    claims=claims,
                    proofs=steps,
                    pending=missing if pending else None,
                )
            )
    if not result.get("outputs") and not any(
        "verified_claims" in eo for eo in result.get("obligations", [])
    ):
        sections.insert(0, _legacy(result, refs))
    if not any(s["claims"] for s in sections):
        return None
    limitation = None
    if result["status"] == "partial":
        limitation = (
            "Một phần yêu cầu vẫn thiếu bằng chứng. Chỉ các kết quả đã xác minh được hiển thị."
        )
    elif limited:
        limitation = "Không đủ thông tin để nối một số kết quả với nguồn hoặc phép tính gốc."
    return dict(sections=sections, sources=_sources(result, details), limitation=limitation)


def answer_reading(run):
    result = run.get("result") or {}
    if result.get("status") == "blocked":
        if result.get("coverage_blocked"):
            return dict(
                sections=[],
                sources=[],
                limitation="Các trang đã xác minh chưa đủ để kết luận. Hãy khôi phục trang còn thiếu hoặc thu hẹp phạm vi câu hỏi.",
            )
        # Only requested labels describe the missing scope. A reason can contain
        # private tool errors, suggestions, or rejected numerical candidates.
        plan = result.get("outputs") or result.get("obligations") or []
        labels = [
            _text(label)
            for item in plan
            if item.get("status") != "verified"
            for label in item.get("needs") or [item.get("label")]
        ]
        names = " · ".join(dict.fromkeys(filter(None, labels)))
        scope = f" Cần đối chiếu thêm {names}." if names else ""
        return dict(
            sections=[],
            sources=[],
            limitation=f"Chưa đủ bằng chứng để trả lời.{scope} Hãy kiểm tra báo cáo đã chọn hoặc nêu rõ chỉ tiêu và kỳ cần đối chiếu.",
        )
    if result.get("status") not in {"complete", "partial"}:
        return None
    try:
        return _reading(result)
    except (KeyError, IndexError, TypeError, ValueError, AttributeError):
        # No GET failure or QA retry for incomplete historical presentation data.
        return None
