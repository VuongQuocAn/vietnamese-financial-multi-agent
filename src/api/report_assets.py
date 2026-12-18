"""Project a saved OCR attempt into an isolated, reproducible EO filing."""

import hashlib
import json
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock

from ..core.persistence import atomic_json
from ..document_processing.note_ocr import substantive
from ..evidence.graph import build_graph
from ..evidence.refined_import import import_refined_document
from ..tools.eo_v2_evidence import DocumentResolver
from ..tools.hybrid_rag import HybridRAGTool
from ..tools.hybrid_retrieval import HybridChunkRetrieval, LocalE5
from .extraction_sessions import read_result
from .report_chunks import encode, project_document, validate_document

_lock = RLock()


def resolver_at(root):
    return DocumentResolver(root / "metadata.json", root / "pages", root / "corpus")


def report_assets(store, identifier, attempt):
    # read_result verifies the document and attempt belong together before path use.
    with store.lock:
        doc = store.load(identifier)
        job = doc["_attempts"].get(attempt, {}).get("job", {})
        if job.get("state") not in {"completed", "partial"}:
            raise ValueError(
                "Phiên OCR chưa có bằng chứng sử dụng được. Xem trạng thái trích xuất."
            )
        data = read_result(store, identifier, attempt)
    root = store.root_for(identifier) / "eo" / identifier / attempt
    with _lock:
        if not root.exists():
            if data.get("config") == "verified-local-import" or doc["_attempts"][attempt].get(
                "coverage", {}
            ).get("partial"):
                raise ValueError("Thiếu snapshot OCR đã nhập. Khôi phục đúng phiên đã ghim.")
            root.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=root.parent) as temporary:
                draft = Path(temporary) / "snapshot"
                project(data, draft)
                draft.rename(root)
    return resolver_at(root)


def filing_alias(identifier, metadata):
    ticker = metadata.get("stock_ticker") or "DOC" + identifier.replace("-", "").upper()
    year = metadata["reporting_year"]
    alias = f"{ticker}_{year}"
    if not re.fullmatch(r"[A-Z0-9]+_20[0-9]{2}", alias):
        raise ValueError("Cần xác nhận mã và năm báo cáo trước khi lập chỉ mục.")
    return alias


def project(data, root):
    metadata = data["metadata"]
    alias = filing_alias(data["document_id"], metadata)
    ticker, year = alias.split("_")
    pages = root / "pages"
    directory = pages / ticker / str(year)
    directory.mkdir(parents=True)
    for record in data["records"]:
        if "invalid_extraction_response" in record["extraction"]["issues"]:
            continue
        output = (record.get("response") or {}).get("output") or {}
        payload = output.get("payload") or {}
        page = record["source"]["page"]["page"]
        blocks = [dict(type="paragraph", text=t) for t in payload.get("context", []) if t]
        for index, table in enumerate(payload.get("tables", [])):
            if any(issue.startswith(f"table_{index}:") for issue in record["extraction"]["issues"]):
                continue
            width = next(
                (
                    c["normalized"]
                    for c in record["extraction"].get("normalizations", [])
                    if c["table"] == index and c["field"] == "columns"
                ),
                table["columns"],
            )
            headers = [[] for _ in range(width)]
            for cell in sorted(table["headers"], key=lambda c: c["row"]):
                if cell["reading"] == "observed" and cell["text"]:
                    headers[cell["column"]].append(cell["text"])
            rows = {}
            for cell in table["cells"]:
                row = rows.setdefault(cell["row"], [""] * width)
                if cell["reading"] == "observed":
                    row[cell["column"]] = cell["text"] or ""
            blocks.append(
                dict(
                    type="table",
                    table=dict(
                        title=payload.get("statement_type") or "",
                        columns=["\n".join(parts) for parts in headers],
                        rows=[rows[i] for i in sorted(rows)],
                    ),
                )
            )
        if blocks:
            atomic_json(
                directory / f"page_{page:04d}.json",
                dict(document_id=alias, page=page, blocks=blocks),
            )
    # Validate each new note independently, before publishing the complete snapshot.
    # A malformed source block on one page must not discard all other evidence.
    note_issues = {}
    for number, note in data.get("notes", {}).items():
        if note["error"]:
            continue
        page = int(number)
        payload = dict(document_id=alias, page=page, blocks=note["blocks"])
        with TemporaryDirectory(dir=root) as temporary:
            probe = Path(temporary)
            src = probe / ticker / str(year) / f"page_{page:04d}.json"
            src.parent.mkdir(parents=True)
            atomic_json(src, payload)
            try:
                manifest_one, facts_one, evidence_one, _ = import_refined_document(probe, alias)
                inputs = (
                    manifest_one,
                    [payload],
                    [e.model_dump(mode="json") for e in evidence_one],
                    [f.model_dump(mode="json") for f in facts_one],
                )
                note_chunks = project_document(*inputs)
                validate_document(note_chunks, *inputs)
                if not any(
                    substantive(m["block"]) for chunk in note_chunks for m in chunk["members"]
                ):
                    raise ValueError("no_substantive_chunk")
            except (KeyError, ValueError, TypeError, IndexError) as error:
                note_issues[number] = f"{type(error).__name__}: {error}"[:200]
                continue
            src.replace(directory / src.name)
    atomic_json(root / "note-projection-issues.json", note_issues)
    index_pages(root, alias, metadata)


def index_pages(
    root, alias, metadata, existing_bundle=None, *, stage=None, projection_version=None
):
    """Index only the pages belonging to this immutable document attempt."""
    from shutil import copytree

    ticker, year = alias.split("_")
    year = int(year)
    pages = root / "pages"
    corpus = root / "corpus"
    bundle = corpus / alias
    if existing_bundle is not None:
        copytree(existing_bundle, bundle)
        manifest = json.loads((bundle / "manifest.json").read_bytes())
    else:
        manifest, facts, evidence, _ = import_refined_document(
            pages, alias, projection_version=projection_version
        )
        bundle.mkdir(parents=True)
        atomic_json(bundle / "manifest.json", manifest)
        atomic_json(
            bundle / "canonical-facts.json",
            dict(
                version="canonical_facts_v1",
                observations=[f.model_dump(mode="json") for f in facts],
                quarantine=[],
            ),
        )
        atomic_json(
            bundle / "document-evidence.json",
            dict(
                version="document_evidence_v1",
                records=[e.model_dump(mode="json") for e in evidence],
                quarantine=[],
            ),
        )
        if stage:
            stage("graph")
        atomic_json(bundle / "graph.json", build_graph(facts, evidence).model_dump(mode="json"))
    atomic_json(
        corpus / "catalog-index.json",
        dict(
            version="vifinbench-json-corpus-v1",
            documents={
                alias: dict(
                    bundle=alias,
                    document_id=manifest["document_id"],
                    snapshot_id=manifest["snapshot_id"],
                )
            },
        ),
    )
    atomic_json(
        root / "metadata.json",
        {
            alias: dict(
                ticker=ticker,
                company_name=metadata["company_name"],
                fiscal_year=year,
                aliases=[],
                statement_scope=metadata.get("reporting_scope") or "unknown",
            )
        },
    )
    filing = resolver_at(root).load(alias)
    if stage:
        stage("retrieval")
    page_rows = [json.loads((pages / pin["path"]).read_bytes()) for pin in manifest["pages"]]
    inputs = (
        manifest,
        page_rows,
        json.loads((bundle / "document-evidence.json").read_bytes())["records"],
        json.loads((bundle / "canonical-facts.json").read_bytes())["observations"],
    )
    chunks = project_document(*inputs)
    validate_document(chunks, *inputs)
    projection = root / "projection"
    projection.mkdir()
    payload = b"".join(encode(chunk) + b"\n" for chunk in chunks)
    (projection / "chunks.jsonl").write_bytes(payload)
    atomic_json(
        projection / "manifest.json",
        dict(
            validation="PASS",
            totals=dict(chunks=len(chunks)),
            documents=[
                dict(
                    document_alias=alias,
                    chunks_file="chunks.jsonl",
                    chunks_sha256=hashlib.sha256(payload).hexdigest(),
                )
            ],
        ),
    )
    encoder = LocalE5(os.environ["RAG_MODEL_CACHE"])
    HybridChunkRetrieval.build(projection, root / "index", encoder)
    return filing, encoder


class AttachedReports(DocumentResolver):
    """One Coordinator scope, with retrieval routed to each pinned snapshot."""

    def __init__(self, storage, reports):
        self.metadata, self.names, self.index = {}, {}, {}
        self.resolvers, self.hybrids = {}, {}
        self.partial_coverage = {}
        for report in reports:
            base = (
                storage.root_for(report["document"]) / "eo"
                if hasattr(storage, "root_for")
                else storage
            )
            root = base / report["document"] / report["attempt"]
            resolver = resolver_at(root)
            alias = report["filing"]
            ready = root / "ready.json"
            coverage = json.loads(ready.read_bytes())["coverage"] if ready.exists() else {}
            if coverage.get("partial"):
                scope = {
                    k: coverage[k]
                    for k in ("partial", "total_pages", "verified_pages", "missing_pages")
                }
                self.partial_coverage[alias] = report["coverage"] = scope
            elif (report.get("coverage") or {}).get("partial"):
                raise ValueError("missing_partial_snapshot")
            if alias in self.metadata or alias not in resolver.index:
                raise ValueError(
                    "Hai phiên đính kèm trùng định danh báo cáo hoặc khác phiên đã ghim."
                )
            self.resolvers[alias] = resolver
            self.metadata[alias] = resolver.metadata[alias]
            pin = self.index[alias] = resolver.index[alias]
            for ticker, names in resolver.names.items():
                self.names.setdefault(ticker, set()).update(names)
            tool = HybridRAGTool()
            tool.projection, tool.index = root / "projection", root / "index"
            self.hybrids[pin["document_id"], pin["snapshot_id"]] = tool

    def load(self, alias):
        return self.resolvers[alias].load(alias)

    def search(self, request, catalog, composition):
        return self.hybrids[request.document_id, request.snapshot_id].search(
            request, catalog, composition
        )

    def close(self):
        for tool in self.hybrids.values():
            tool.close()
