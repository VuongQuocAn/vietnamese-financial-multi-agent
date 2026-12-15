"""Thin durable sessions around the existing M1–M2 PDF runtime."""

import hashlib
import json
import re
from collections import Counter
from functools import lru_cache
from time import monotonic

from ..accounting.automated_extraction import extract_financial_page
from ..accounting.context_resolution import ContextEvidence
from ..accounting.financial_runtime import process_financial_pdf
from ..accounting.quality import assess_evidence_for_task, evidence_from_automated_records
from ..accounting.statement_resolution import resolve_statement_type
from ..document_processing.financial_discovery import discover_financial_pages
from ..document_processing.gemini_ingestion import load_pages
from ..document_processing.note_ocr import read_note
from ..evidence.refined_context import context_lines
from ..evidence.refined_import import _reference
from .document_store import atomic_json, fail, now, safe_path

CONFIG = "w04-v1:discovery100:extraction200"


class SessionStopped(Exception):
    pass


class SessionService:
    """Keep the existing key-pool service and cap calls across both phases."""

    def __init__(self, jobs):
        self.jobs, self.calls = jobs, 0
        self.requests = []

    def generate(self, *args, **kwargs):
        if self.jobs.stopping.is_set():
            raise SessionStopped("application_interrupted")
        if self.calls >= self.jobs.request_limit:
            raise SessionStopped("request_limit")
        if self.jobs.service is None:
            raise SessionStopped("service_not_configured")
        self.calls += 1
        started = monotonic()
        outcome = self.jobs.service.generate(*args, **kwargs)
        self.requests.append(
            dict(
                request_id=args[0].request_id,
                schema=args[0].output_spec.schema_ref.name,
                seconds=monotonic() - started,
                attempts=getattr(self.jobs.service, "last_attempts", []),
            )
        )
        return outcome


def snapshot_path(store, doc, attempt_id):
    if attempt_id not in doc["_attempts"]:
        fail(404, "attempt_not_found", "Không tìm thấy phiên xử lý của tài liệu.")
    return safe_path(
        store.root_for(doc["id"]), "documents", doc["id"], "attempts", attempt_id, "result.json"
    )


def read_result(store, identifier, attempt_id):
    with store.lock:
        doc = store.load(identifier)
        path = snapshot_path(store, doc, attempt_id)
        if not path.is_file():
            fail(409, "snapshot_unavailable", "Phiên chưa có kết quả được lưu.")
        return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=12)
def _saved_page_index(root, manifest_path):
    """Read one immutable extraction projection. Keep only page display data."""
    from .cloud_index import source_location

    manifest = json.loads(manifest_path.read_bytes())
    headers_path = safe_path(root, "display-headers.json")
    headers = json.loads(headers_path.read_bytes()) if headers_path.is_file() else {}
    displays = (
        headers.get("pages", {})
        if (headers.get("document") == root.parent.name and headers.get("attempt") == root.name)
        else {}
    )
    pages = {}
    for pin in manifest["pages"]:
        raw = safe_path(root / "pages", pin["path"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != pin["sha256"]:
            fail(409, "source_mismatch", "Trang OCR không khớp phiên đã lưu.")
        page = json.loads(raw)
        if page["page"] != pin["page"] or page["document_id"] != manifest["document_alias"]:
            fail(409, "page_mismatch", "Định danh trang nguồn không khớp.")
        blocks = page["blocks"]
        overlay = displays.get(str(pin["page"]), {})
        if overlay.get("sha256") == pin["sha256"]:
            for i, block in enumerate(blocks):
                table = block.get("table")
                labels = overlay["blocks"].get(str(i))
                if (
                    table
                    and labels
                    and not any(table["columns"])
                    and len(labels) == len(table["columns"])
                ):
                    table["display_columns"] = labels
        context = [
            ContextEvidence(
                raw_text=b["text"],
                provenance=[_reference(page, pin, f"/blocks/{i}/text")],
                status="uncertain" if b.get("uncertain") else "resolved",
            )
            for i, b in enumerate(blocks)
            if b.get("text")
        ]
        form = resolve_statement_type(context_lines(context)).statement_type
        pages[pin["page"]] = dict(blocks=blocks, cells={}, form=form, sha256=pin["sha256"])
        if page.get("coordinates"):
            pages[pin["page"]]["locations"] = {
                pointer: location
                for pointer in page["coordinates"]
                if (location := source_location(page, pointer))
            }
    facts = json.loads((manifest_path.parent / "canonical-facts.json").read_bytes())
    for fact in facts["observations"]:
        if any(fact[k] != manifest[k] for k in ("document_id", "snapshot_id")):
            continue
        meta = fact["source_metadata"]
        page = pages.get(fact["sources"][0]["reference"]["anchor"]["page"]["page"])
        if page and meta.get("artifact_sha256") == page["sha256"]:
            # Headerless legacy tables also contain codes and note numbers.
            # Only annotate a value if its column has identifiable context.
            if not fact["raw_header"] and not fact["context"]["period"]:
                block = page["blocks"][int(meta["json_pointer"].split("/")[2])]
                table = block["table"]
                col = meta["source_column"]
                labels = table.get("display_columns") or table["rows"][0]
                if col >= len(labels) or not re.fullmatch(
                    r"(?:năm\s+)?\d{4}|\d{1,2}/\d{1,2}/\d{4}", labels[col].strip(), re.I
                ):
                    continue
            page["cells"][meta["json_pointer"]] = dict(
                value=fact["value"],
                period=fact["context"]["period"],
                scale=fact["context"]["scale"],
            )
    return pages


def saved_pages(store, result):
    root = safe_path(
        store.root_for(result["document_id"]), "eo", result["document_id"], result["attempt_id"]
    )
    manifests = list((root / "corpus").glob("*/manifest.json"))
    if len(manifests) > 1:
        fail(409, "ambiguous_snapshot", "Phiên có nhiều manifest nguồn.")
    return _saved_page_index(root, manifests[0]) if manifests else {}


def inventory_response(result, pages=None):
    fields = (
        "statement_type",
        "classification",
        "description",
        "has_financial_table",
        "has_notes_text",
        "uncertainty",
        "selected",
        "reason",
        "method",
    )
    return dict(
        document_id=result["document_id"],
        attempt_id=result["attempt_id"],
        metadata_revision=result["metadata_revision"],
        pages=[
            dict(
                pdf_page=p["page"],
                **{k: p[k] for k in fields},
                extraction_status=p["extraction_status"],
                form=p["statement_type"] or (pages or {}).get(p["page"], {}).get("form"),
            )
            for p in result["inventory"]
        ],
    )


def evidence_response(result, statement, offset, limit, page=None, pages=None):
    items = result["items"]
    if page is not None:
        items = [i for i in items if any(s["pdf_page"] == page for s in i["sources"])]
    if statement:
        items = [i for i in items if i["context"]["statement_type"] == statement]
    return dict(
        document_id=result["document_id"],
        attempt_id=result["attempt_id"],
        metadata_revision=result["metadata_revision"],
        snapshot_revision=result["snapshot_revision"],
        items=items[offset : offset + limit],
        invalid_pages=[p for p in result["invalid_pages"] if page is None or p["pdf_page"] == page],
        pdf_page=page,
        source_page=(pages or {}).get(page),
        annotations=dict(arithmetic=[], relationships=[]),
        offset=offset,
        limit=limit,
        total=len(items),
    )


def project_items(quality, records, content_id):
    by_page = {r["source"]["page"]["page"]: r for r in records}
    items = []
    for assessment in quality.items:
        e = assessment.evidence
        page = e.extraction.provenance[0].anchor.page.page
        index = int(e.evidence_id.rsplit("/", 1)[1])
        link = by_page[page]["extraction"]["links"][index]
        binding = {k: link[k] for k in ("table", "row", "column")}
        items.append(
            dict(
                evidence_id=e.evidence_id,
                source_item_code=e.source_item_code,
                canonical_item_id=e.canonical_item_id,
                raw_label=link["raw_label"],
                raw_header=e.raw_header,
                value=e.extraction.value.model_dump(mode="json"),
                context=e.extraction.context.model_dump(mode="json"),
                extraction_issues=e.extraction_issues,
                quality=dict(
                    decision=assessment.decision,
                    issues=[i.model_dump(mode="json") for i in assessment.issues],
                    caveats=assessment.caveats,
                ),
                sources=[
                    dict(
                        content_id=content_id,
                        pdf_page=ref.anchor.page.page,
                        source_pointer=ref.source_pointer,
                        provenance_level=ref.provenance_level,
                        bbox=None,
                    )
                    for ref in e.extraction.provenance
                ],
                binding=binding if all(v is not None for v in binding.values()) else None,
                financial_fact_verified=False,
            )
        )
    items.sort(
        key=lambda i: (
            i["sources"][0]["pdf_page"],
            *[(i["binding"] or {}).get(k, -1) for k in ("table", "row", "column")],
            i["evidence_id"],
        )
    )
    return items


def usable_item(item):
    return item["value"]["normalized_value"] is not None and item["quality"]["decision"] in (
        "usable",
        "usable_with_caveat",
    )


def page_problems(record):
    return [
        issue
        for issue in record["extraction"]["issues"]
        if issue.startswith("table_") or issue in {"invalid_extraction_response", "tables_missing"}
    ]


def run_extraction(jobs, identifier):
    store = jobs.store
    with store.lock:
        doc = store.load(identifier)
        job = doc["job"]
        jobs._state(doc, "processing")
    result = dict(
        document_id=identifier,
        attempt_id=job["id"],
        metadata_revision=job["metadata_revision"],
        metadata=doc["metadata"]["values"],
        config=CONFIG,
        model=jobs.model,
        created_at=now(),
        snapshot_revision=0,
        inventory=[],
        records=[],
        notes={},
        items=[],
        invalid_pages=[],
        quality=None,
    )
    path = snapshot_path(store, doc, job["id"])
    path.parent.mkdir(parents=True, exist_ok=True)
    service = SessionService(jobs)
    identity = doc["runtime_identity"]
    options = dict(
        symbol=identity["symbol"],
        year=identity["year"],
        service=service,
        credential_ref=jobs.credential_ref,
        model=jobs.model,
    )
    result["requests"] = service.requests
    cache, discovery_cache, note_cache = {}, {}, {}
    # Immutable, revision-matched OCR is rebound to the rendered page before reuse.
    for attempt_id, attempt in reversed(list(doc["_attempts"].items())):
        if attempt_id == job["id"] or attempt["revision"] != job["metadata_revision"]:
            continue
        old_path = snapshot_path(store, doc, attempt_id)
        if not old_path.is_file():
            continue
        old = json.loads(old_path.read_text(encoding="utf-8"))
        if old["config"] != CONFIG or old["model"] != jobs.model:
            continue
        for key, note in old.get("notes", {}).items():
            if not note.get("error") and note["blocks"]:
                note_cache.setdefault(key, (attempt_id, note))
        for record in old["records"]:
            if any(issue.startswith("table_") for issue in page_problems(record)):
                # Re-validate the previous raw against the identical rendered image first.
                cache.setdefault(record["source"]["page"]["page"], record)
            elif not page_problems(record) and any(
                usable_item(i) and i["sources"][0]["pdf_page"] == record["source"]["page"]["page"]
                for i in old["items"]
            ):
                cache.setdefault(record["source"]["page"]["page"], record)
        for page in old["inventory"]:
            if page["classification"] != "uncertain" and not page["uncertainty"]:
                discovery_cache.setdefault(page["page"], page)

    def persist():
        valid = [
            r
            for r in result["records"]
            if "invalid_extraction_response" not in r["extraction"]["issues"]
        ]
        quality = assess_evidence_for_task(evidence_from_automated_records(valid))
        result["quality"] = quality.model_dump(mode="json")
        result["items"] = project_items(quality, valid, doc["content_id"])
        result["invalid_pages"] = [
            dict(pdf_page=e["pdf_page"], issues=[e["code"]]) for e in job["page_errors"]
        ]
        result["snapshot_revision"] += 1
        counts = Counter(p["statement_type"] for p in result["inventory"])
        job["summary"] = dict(
            statement_pages={k: counts[k] for k in ("B01", "B02", "B03", "B09")},
            evidence_items=len(result["items"]),
            usable_items=sum(map(usable_item, result["items"])),
        )
        with store.lock:
            atomic_json(path, result)
            doc["latest_result"] = dict(
                attempt_id=job["id"], metadata_revision=job["metadata_revision"]
            )
            jobs._state(doc, job["state"], job["error"])

    def discovery_page(record):
        if record["statement_type"] == "B09" or record["classification"] == "notes":
            record.update(selected=True, reason="note_content")
        record["extraction_status"] = "pending" if record["selected"] else "not_selected"
        result["inventory"].append(record)
        job["progress"]["discovery"]["completed_pages"] = len(result["inventory"])
        persist()
        if jobs.stopping.is_set():
            raise SessionStopped("application_interrupted")

    stop = None
    try:
        persist()
        discover_financial_pages(
            store.file(identifier),
            **options,
            cached_predictions=discovery_cache,
            on_page=discovery_page,
        )
        selected = [p for p in result["inventory"] if p["selected"]]
        job["phase"] = "extraction"
        job["ocr_started_at"] = now()
        progress = dict(
            completed_pages=0, selected_pages=len(selected), valid_pages=0, invalid_pages=0
        )
        note_count = sum(p["reason"] == "note_content" for p in selected)
        if note_count:
            progress.update(notes_total=note_count, notes_done=0)
        job["progress"]["extraction"] = progress
        persist()
        for page in selected:
            number = page["page"]
            if jobs.stopping.is_set():
                raise SessionStopped("application_interrupted")
            if page["reason"] == "note_content":
                try:
                    (src,) = load_pages(
                        store.file(identifier),
                        symbol=identity["symbol"],
                        year=identity["year"],
                        pages=[number],
                        dpi=200,
                    )
                    previous, note = note_cache.get(str(number), (None, {}))
                    if note.get("source") == src.source:
                        note = dict(note, reused_from=previous)
                    else:
                        note = read_note(service, src, jobs.credential_ref, jobs.model)
                    result["notes"][str(number)] = note
                    problem = note["error"]
                except SessionStopped:
                    raise
                except Exception as exc:
                    problem = "note_ocr_" + type(exc).__name__
                page["extraction_status"] = "invalid" if problem else "valid"
                if problem:
                    job["page_errors"].append(
                        dict(pdf_page=number, phase="extraction", code=problem, retryable=True)
                    )
                progress["notes_done"] += 1
                progress["completed_pages"] += 1
                progress["invalid_pages" if problem else "valid_pages"] += 1
                persist()
                continue
            try:
                part = process_financial_pdf(
                    store.file(identifier), **options, pages=[number], cached_records=cache
                )
                (record,) = part["records"]
                problems = page_problems(record)
                if any(issue.startswith("table_") for issue in problems):
                    # Persist the first response, even if the bounded second call fails.
                    result.setdefault("ocr_retries", []).append(
                        dict(page=number, previous=record, issues=problems)
                    )
                    result["records"].append(record)
                    persist()
                    (src,) = load_pages(
                        store.file(identifier),
                        symbol=identity["symbol"],
                        year=identity["year"],
                        pages=[number],
                        dpi=200,
                    )
                    old_tables = (
                        ((record.get("response") or {}).get("output") or {})
                        .get("payload", {})
                        .get("tables", [])
                    )
                    details = [
                        f"table_{idx} declares {table['columns']} columns; "
                        f"header positions (row, column): "
                        f"{[(h['row'], h['column']) for h in table['headers'][:32]]}"
                        for idx, table in enumerate(old_tables)
                        if any(issue.startswith(f"table_{idx}:") for issue in problems)
                    ]
                    retry = extract_financial_page(
                        service,
                        src,
                        credential_ref=jobs.credential_ref,
                        model=jobs.model,
                        feedback="; ".join(problems + details),
                    )
                    new_tables = (
                        ((retry.get("response") or {}).get("output") or {})
                        .get("payload", {})
                        .get("tables", [])
                    )
                    keep = [
                        t
                        for idx, t in enumerate(old_tables)
                        if not any(p.startswith(f"table_{idx}:") for p in problems)
                    ]
                    if not page_problems(retry) and all(t in new_tables for t in keep):
                        record = retry
                    else:
                        result["ocr_retries"][-1]["unselected_response"] = retry
                    result["records"][-1] = record
                else:
                    result["records"].append(record)
                persist()
                problems = page_problems(record)
                if not any(
                    usable_item(i) and i["sources"][0]["pdf_page"] == number
                    for i in result["items"]
                ):
                    problems.append("no_usable_evidence")
                page["extraction_status"] = "invalid" if problems else "valid"
                if problems:
                    job["page_errors"].append(
                        dict(
                            pdf_page=number,
                            phase="extraction",
                            code=", ".join(problems),
                            retryable=True,
                        )
                    )
            except SessionStopped:
                raise
            except Exception:
                page["extraction_status"] = "error"
                job["page_errors"].append(
                    dict(
                        pdf_page=number,
                        phase="extraction",
                        code="page_extraction_failed",
                        retryable=True,
                    )
                )
            progress["completed_pages"] += 1
            progress[
                "valid_pages" if page["extraction_status"] == "valid" else "invalid_pages"
            ] += 1
            persist()
    except SessionStopped as error:
        stop = str(error)
    except Exception:
        stop = "extraction_session_failed"
    usable = any(map(usable_item, result["items"])) or any(
        not note["error"] for note in result["notes"].values()
    )
    incomplete = (
        stop
        or job["page_errors"]
        or any(p["uncertainty"] or p["classification"] == "uncertain" for p in result["inventory"])
        or not job["progress"].get("extraction")
        or not job["progress"]["extraction"]["selected_pages"]
    )
    state = "partial" if usable and incomplete else "completed" if usable else "failed"
    if (
        not usable
        and not stop
        and any(p["statement_type"] == "B09" for p in result["inventory"])
        and not any(p["selected"] for p in result["inventory"])
    ):
        state = "partial"
    if stop == "application_interrupted":
        state = "interrupted"
    job["phase"] = "finalizing" if not stop else job["phase"]
    job["state"] = state
    job["error"] = (
        dict(
            code=stop or "no_usable_evidence",
            message="Chưa hoàn tất phân tích. Kết quả đã lưu được giữ lại.",
            retryable=True,
        )
        if stop or state == "failed"
        else None
    )
    persist()
