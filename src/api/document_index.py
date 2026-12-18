"""Publish complete WEB-04 snapshots only after local retrieval and graph checks."""

import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from ..core.persistence import atomic_json
from ..document_processing.note_ocr import substantive
from ..evidence.json_catalog import json_document_composition, resolve_pointer
from ..evidence.refined_import import WEB_UPLOAD_PROJECTION
from ..tools.hybrid_rag import HybridRAGTool, SearchHybridEvidenceRequest
from ..tools.hybrid_retrieval import HybridChunkRetrieval
from .cloud_index import Partition, Report, source_location
from .document_store import DocumentError, safe_path, verified_rows
from .report_assets import _lock, filing_alias, index_pages
from .report_chunks import digest


def citation_page(root, ref):
    """Resolve one immutable source without loading unrelated pages and facts."""
    if not ref.get("page_sha256"):
        return None
    alias = ref["filing"]
    scope = ref.get("report") or {}
    if (
        scope.get("document", root.parent.name) != root.parent.name
        or scope.get("attempt", root.name) != root.name
        or scope.get("filing", alias) != alias
        or not alias.replace("_", "").isalnum()
    ):
        raise ValueError("citation_scope_mismatch")
    manifest_path = safe_path(root, "corpus", alias, "manifest.json")
    if not manifest_path.is_file():
        raise ValueError("citation_manifest_missing")
    manifest = json.loads(manifest_path.read_bytes())
    pin = next((p for p in manifest["pages"] if p["page"] == ref["page"]), None)
    if (
        manifest["document_alias"] != alias
        or any(ref[k] != manifest[k] for k in ("document_id", "snapshot_id"))
        or not pin
        or pin["sha256"] != ref["page_sha256"]
    ):
        raise ValueError("citation_snapshot_mismatch")
    raw = safe_path(root / "pages", pin["path"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != pin["sha256"]:
        raise ValueError("citation_source_changed")
    page = json.loads(raw)
    if (
        page["page"] != ref["page"]
        or page["document_id"] != alias
        or str(resolve_pointer(page, ref["pointer"])) != str(ref["source_value"])
    ):
        raise ValueError("citation_value_mismatch")
    return page


def citation_location(root, ref):
    try:
        page = citation_page(root, ref)
        return source_location(page, ref["pointer"]) if page else None
    except (OSError, KeyError, IndexError, ValueError, TypeError, DocumentError):
        return None


def _items(facts, pages, content_id):
    """Give the existing Library the original value cell and its direct-QA assessment."""
    for fact in facts:
        ref = fact["sources"][0]["reference"]
        number = ref["anchor"]["page"]["page"]
        pointer = ref["source_pointer"]
        _, _, block, _, _, row, column = pointer.split("/")
        location = source_location(pages[number], pointer)
        yield dict(
            evidence_id=fact["local_observation_id"],
            source_item_code=fact["source_item_code"],
            canonical_item_id=fact["canonical_item_id"],
            raw_label=fact["context"]["raw_item_label"],
            raw_header=fact["raw_header"],
            value=fact["value"],
            context=fact["context"],
            extraction_issues=[
                i["detail"] for i in fact["resolution_issues"] if i["code"] == "m2_extraction_issue"
            ],
            quality=fact["quality_context"][0],
            binding=dict(table=int(block), row=int(row), column=int(column)),
            sources=[
                dict(
                    content_id=content_id,
                    pdf_page=number,
                    source_pointer=pointer,
                    provenance_level=ref["provenance_level"],
                    location=location,
                )
            ],
            financial_fact_verified=False,
        )


def _check_retrieval(root, filing, encoder, pages):
    # Use the same pinned search and evidence hydration that the QA runner uses.
    blocks = [b for p in pages for b in p["blocks"] if substantive(b)]
    if not blocks:
        raise ValueError("empty_document_content")
    query = next(
        (
            r[0]
            for b in blocks
            if b["type"] == "table"
            for r in b["table"]["rows"]
            if r and r[0].strip()
        ),
        blocks[0].get("text", ""),
    )
    tool = HybridRAGTool()
    tool.retrieval = HybridChunkRetrieval(root / "projection", root / "index", encoder)
    try:
        request = SearchHybridEvidenceRequest(**filing.pins, query=query.strip()[:100], top_k=1)
        result = tool.search(request, filing.catalog, json_document_composition(filing.catalog))
        if not result.documents.matches:
            raise ValueError("retrieval_probe_failed")
        return len(tool.retrieval.rows)
    finally:
        tool.close()


def _asset_hashes(root):
    # Only this attempt. A crash after rename and before job completion must
    # never promote missing, damaged, or unrelated assets on resume.
    files = {}
    for path in sorted(root.rglob("*")):
        if path.is_file() and path.name != "ready.json":
            with safe_path(root, path.relative_to(root)).open("rb") as stream:
                files[path.relative_to(root).as_posix()] = hashlib.file_digest(
                    stream, "sha256"
                ).hexdigest()
    return files


def build_document_index(store, identifier, attempt, metadata, pages, progress=None):
    """Project sorted, validated pages and publish all assets in one directory rename."""
    doc = store.load(identifier)
    alias = filing_alias(identifier, metadata)
    if attempt not in doc["_attempts"] or metadata != doc["metadata"]["values"]:
        raise ValueError("index_attempt_mismatch")
    pages = sorted(pages, key=lambda page: page["page"])
    verified = [p["page"] for p in pages]
    expected = set(range(1, doc["page_count"] + 1))
    missing = sorted(expected.difference(verified))
    if (
        not verified
        or verified != sorted(expected.intersection(verified))
        or any(type(p["page"]) is not int or p["document_id"] != alias for p in pages)
    ):
        raise ValueError("index_page_identity_mismatch")
    if missing and (
        not (
            doc["_attempts"][attempt]["job"].get("cache_only")
            or (
                doc["_attempts"][attempt]["job"].get("recovering")
                and doc.get("coverage", {}).get("partial")
                and set(doc["coverage"]["verified_pages"]) < set(verified)
            )
        )
        or verified != [row["pdf_page"] for row in verified_rows(doc)]
        or any(
            page.get("status") != "accepted"
            or any(block.get("uncertain") for block in page["blocks"])
            for page in pages
        )
    ):
        raise ValueError("index_page_identity_mismatch")
    target = safe_path(store.root, "eo", identifier, attempt)
    source = dict(content_id=doc["content_id"], metadata_sha256=digest(metadata))
    fingerprint = digest([source, pages])
    timings = {}
    stage_name = None
    start = perf_counter()

    def stage(name):
        nonlocal start, stage_name
        now = perf_counter()
        if stage_name:
            timings[stage_name] = round((now - start) * 1000, 2)
        if name and progress:
            progress(name)
        start, stage_name = now, name

    with _lock:
        if target.exists():
            saved = json.loads((target / "ready.json").read_bytes())
            if saved["fingerprint"] != fingerprint or saved.pop("assets") != _asset_hashes(target):
                raise ValueError("immutable_snapshot_mismatch")
            return saved
        target.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=target.parent) as work:
            stage("canonical")
            root = Path(work) / "snapshot"
            directory = (root / "pages").joinpath(*alias.split("_"))
            directory.mkdir(parents=True)
            for page in pages:
                atomic_json(directory / f"page_{page['page']:04d}.json", dict(page, source=source))
            filing, encoder = index_pages(
                root, alias, metadata, stage=stage, projection_version=WEB_UPLOAD_PROJECTION
            )
            chunks = _check_retrieval(root, filing, encoder, pages)
            stage("visualization")
            pin = dict(filing=alias, **filing.pins)
            bundle = root / "corpus" / alias
            graph = Partition(Report(bundle, root / "pages", fingerprint, dict(pin=pin)))
            counts = dict(graph.summary, chunks=chunks)
            del counts["pin"]
            facts = json.loads((bundle / "canonical-facts.json").read_bytes())["observations"]
            items = list(_items(facts, graph.pages, doc["content_id"]))
            indexed = [p["page"] for p in pages if p["blocks"]]
            notes = {p["page"] for p in pages if p.get("statement_type") == "B09"}
            note_pages = {
                p["page"]
                for p in pages
                if p["page"] in notes and any(map(substantive, p["blocks"]))
            }
            coverage = dict(
                total_pages=doc["page_count"],
                verified_pages=verified,
                missing_pages=missing,
                partial=bool(missing),
                pages=indexed,
                notes_indexed=sorted(note_pages),
                notes_inventory=sorted(notes - note_pages),
                started_at=doc["_attempts"][attempt]["job"].get("started_at")
                or doc.get("created_at"),
                projection_issues={},
            )
            stage(None)
            result = dict(
                **pin,
                fingerprint=fingerprint,
                counts=counts,
                timings_ms=timings,
                coverage=coverage,
                items=items,
            )
            atomic_json(root / "ready.json", dict(result, assets=_asset_hashes(root)))
            root.rename(target)
            return result
