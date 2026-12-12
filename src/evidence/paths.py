"""Query-specific entity paths over pinned evidence; links are retrieval hints only."""

from __future__ import annotations

import re
from collections.abc import Collection
from decimal import DecimalException
from typing import TYPE_CHECKING, Any, Literal, TypedDict

from .search import normalize_search, rank_search_candidates

if TYPE_CHECKING:
    from ..tools.eo_v2_evidence import EvidenceWorkspace

Method = Literal["graph", "text", "hybrid"]
_MARKER = r"\((?:[ivxlcdm]+|[0-9]+)\)"


class EvidencePath(TypedDict):
    source: dict[str, Any]
    target: dict[str, Any]
    source_context: list[dict[str, Any]]
    target_context: list[dict[str, Any]]
    entity: str
    relation: str
    verification: Literal["retrieval_hint"]


class PathBundle(TypedDict):
    anchor: str
    targets: list[str]
    paths: list[EvidencePath]
    method: Method
    exact: bool


def _term(value: str) -> str:
    # Reference markers describe source formatting, never an entity identity.
    value = re.sub(rf"^\s*{_MARKER}\s*|\s*{_MARKER}\s*$", "", value, flags=re.I)
    return normalize_search(value)


def _rows(view: dict[str, Any]) -> list[tuple[str, str, list[str]]]:
    rows = list(view.get("rows", {}).items())
    names = []
    for index, (row_id, row) in enumerate(rows):
        if not row:
            continue
        names.append((row_id, _term(str(row[0])), []))
        # A label-only continuation row is part of the printed row hierarchy.
        if index + 1 < len(rows):
            child_id, following = rows[index + 1]
            if (
                following
                and str(following[0]).strip()
                and not any(str(cell).strip() for cell in following[1:])
            ):
                names.append(
                    (row_id, _term(str(row[0])) + " " + _term(str(following[0])), [child_id])
                )
    return names


def _refs(view: dict[str, Any], term: str) -> list[str]:
    if "rows" in view:
        return list(dict.fromkeys(row for row, label, _ in _rows(view) if label == term))
    return [""] if f" {term} " in f" {normalize_search(view.get('text', ''))} " else []


def _context(view: dict[str, Any], row: str, term: str) -> list[str]:
    return list(
        dict.fromkeys(
            child
            for key, label, children in _rows(view)
            if key == row and label == term
            for child in children
        )
    )


def follow(
    workspace: EvidenceWorkspace,
    source_id: str,
    entity: str,
    query: str,
    *,
    visible: Collection[str],
    method: Method = "graph",
    limit: int = 5,
    allowed_filings: Collection[str] | None = None,
    question: str = "",
) -> PathBundle:
    """Find a next evidence leg without converting mention links into claim support.

    The caller must render returned targets and maintain its own visible set before
    using them in reasoning. Whole-table targets keep their matched row citations
    in paths; no target is marked shown here. Cross-filing lookup is opt-in and
    restricted to filings already selected in this request.
    """
    from ..tools.eo_v2_evidence import dump, number

    if method not in {"graph", "text", "hybrid"} or not 1 <= limit <= 20:
        raise ValueError("invalid_path_request")
    base = workspace.base_id(source_id)
    if base not in workspace.entries or not workspace.was_shown(source_id, visible):
        raise ValueError("anchor_not_shown")
    # Validate the original coordinate before normalizing a cell to its row.
    workspace.citation(source_id, workspace.entries)
    try:
        number(entity.strip())
    except (DecimalException, ValueError):
        pass
    else:
        raise ValueError("entity_is_quantity")
    term = _term(entity)
    entry = workspace.entries[base]
    refs = _refs(entry["view"], term) if term else []
    selected_row = source_id.removeprefix(base).split("C", 1)[0]
    if selected_row:
        refs = [row for row in refs if row == selected_row]
    if not refs:
        raise ValueError("entity_not_in_anchor")
    if any(
        not workspace.was_shown(base + child, visible)
        for row in refs
        for child in _context(entry["view"], row, term)
    ):
        raise ValueError("anchor_context_not_shown")
    # A whole table may contain repeated labels; preserve each actual row.
    anchors = [
        (
            workspace.citation(base + row, workspace.entries),
            [
                workspace.citation(base + child, workspace.entries)
                for child in _context(entry["view"], row, term)
            ],
        )
        for row in refs
    ]
    aliases = list(dict.fromkeys(allowed_filings or [entry["filing"]]))
    if any(alias not in workspace.active for alias in aliases):
        raise ValueError("path_filing_not_selected")

    candidates: dict[str, str] = {}
    row_refs: dict[str, list[str]] = {}
    for alias in aliases:
        filing = workspace.filings[alias]
        if method == "graph":
            keys = []
            for record in filing.catalog.evidence:
                if record.kind not in {"table", "text"} or record.source_metadata.get("uncertain"):
                    continue
                view = (
                    {
                        "rows": {
                            f"R{i}": row
                            for i, row in enumerate(
                                record.source_metadata["original_table"]["rows"], 1
                            )
                        }
                    }
                    if record.kind == "table"
                    else {"text": record.raw_text}
                )
                matched = _refs(view, term)
                if not matched:
                    continue
                key = workspace.add(filing, record, "entity_path")
                if key:
                    keys.append(key)
                    row_refs[key] = matched
        elif method == "text":
            keys, _ = workspace.lookup(filing, entity)
        else:
            keys = workspace.search(entity + " " + query, alias=alias)
        for key in keys:
            if key == base:
                continue
            view = workspace.entries[key]["view"]
            row_refs.setdefault(key, _refs(view, term))
            candidates[key] = dump(view)

    rank_query = question + " " + query if question else query
    targets = rank_search_candidates(candidates, [rank_query], top_k=limit)
    paths: list[EvidencePath] = []
    for target in targets:
        matched = row_refs[target]
        for row in matched or [""]:
            target_source = workspace.citation(target + row, workspace.entries)
            target_context = [
                workspace.citation(target + child, workspace.entries)
                for child in _context(workspace.entries[target]["view"], row, term)
            ]
            for anchor, source_context in anchors:
                paths.append(
                    dict(
                        source=anchor,
                        target=target_source,
                        source_context=source_context,
                        target_context=target_context,
                        entity=entity,
                        relation="same_printed_entity" if matched else "query_match",
                        verification="retrieval_hint",
                    )
                )
    result: PathBundle = dict(
        anchor=source_id,
        targets=list(targets),
        paths=paths,
        method=method,
        exact=any(path["relation"] == "same_printed_entity" for path in paths),
    )
    workspace.traces.append(dict(tool="evidence_path", query=query, **result))
    return result
