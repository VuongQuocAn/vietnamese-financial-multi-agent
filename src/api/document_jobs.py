"""Durable, per-page extraction for local FinTrace documents. One writer per store."""

import hashlib
import json
import os
import random
import re
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from copy import deepcopy
from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, ValidationError

from ..core.luna import GRID_PROMPT, MODEL, PROMPT, REVIEW_PROMPT, VERSION, Luna, OcrError
from ..core.persistence import atomic_json
from ..document_processing.metadata_preflight import empty_suggestions
from ..document_processing.native_pdf import inspect_page, render_page
from ..document_processing.page_evidence import PageOutput, refined_page
from .document_index import build_document_index
from .document_store import fail, now, restore_partial, safe_path, verified_rows
from .extraction_sessions import snapshot_path
from .report_assets import filing_alias


class Prediction(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", hide_input_in_errors=True)
    company_name: str | None
    reporting_year: int | None
    period_text: str | None
    stock_ticker: str | None
    reporting_scope: Literal["separate", "consolidated"] | None
    statement_type: Literal["B01", "B02", "B03", "B09"] | None
    content: PageOutput


SCHEMA = Prediction.model_json_schema()


def digest(data):
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


STRATEGY = digest(
    [VERSION, MODEL, PROMPT, SCHEMA, "native-v1", 150, 200, "full", "high", "original"]
)


def norm(value):
    return " ".join(str(value or "").casefold().split())


def metadata_for(pages, content_id):
    suggestions = empty_suggestions()
    for p in pages:
        hints = p["prediction"]
        text = norm(p["raw_text"])
        for key in suggestions:
            value = hints.get(key)
            if key == "reporting_period":
                printed = hints.get("period_text")
                if not printed or len(printed) > 500 or norm(printed) not in text:
                    continue
                label = norm(printed)
                kind = (
                    "as_of"
                    if label.startswith("tại ngày")
                    else "quarter"
                    if "quý" in label
                    else "fiscal_year"
                    if "năm" in label
                    else None
                )
                if not kind:
                    continue
                value = {"value": printed, "type": kind}
            if not value:
                continue
            if key == "reporting_period":
                raw = value["value"]
            elif key == "reporting_year":
                raw = hints.get("period_text")
                if not raw or not 2000 <= value <= 2099 or str(value) not in raw:
                    continue
            elif key == "reporting_scope":
                raw = "hợp nhất" if value == "consolidated" else "riêng"
            elif key == "stock_ticker":
                if not re.fullmatch("[A-Z0-9]{2,10}", value):
                    continue
                raw = value
            else:
                raw = value
            if len(raw) > 500 or not norm(raw) or norm(raw) not in text:
                continue
            field = suggestions[key]
            source = dict(pdf_page=p["page"], content_id=content_id)
            same = next((c for c in field["candidates"] if norm(c["value"]) == norm(value)), None)
            if same:
                same["sources"].append(source)
            else:
                field["candidates"].append(dict(value=value, raw_text=raw, sources=[source]))
            field["status"] = "resolved" if len(field["candidates"]) == 1 else "uncertain"
            if field["status"] == "uncertain":
                field["issues"] = ["conflicting_candidates"]
    return suggestions


def native_prediction(info):
    # Only explicit report headings; financial values and file names are never metadata.
    lines = [x.strip() for x in info["raw_text"].splitlines() if x.strip()][:12]
    names = [
        x
        for x in lines
        if re.match(r"^(?:công ty|tổng công ty|ngân hàng|tập đoàn)\s+", x, re.I)
        and "kiểm toán" not in x.casefold()
    ]
    years = [
        (x, m[1])
        for x in lines
        if (
            m := re.search(
                r"\bnăm(?: tài chính)?(?: kết thúc ngày \d\d?[/.-]\d\d?[/.-])?\s*(20\d\d)\b",
                x,
                re.I,
            )
        )
    ]
    period, year = years[0] if len(set(x[1] for x in years)) == 1 else (None, None)
    form = re.search(r"\bB\s*0([1239])\s*[-–]?\s*DN\b", " ".join(lines), re.I)
    return Prediction(
        company_name=names[0] if len(set(names)) == 1 else None,
        reporting_year=int(year) if year else None,
        period_text=period,
        stock_ticker=None,
        reporting_scope=None,
        statement_type="B0" + form[1] if form else None,
        content=info["output"],
    )


BUSY = {"queued", "processing", "indexing"}
CONTENT_ERRORS = {
    "quality",
    "schema",
    "table_structure",
    "uncertain_block",
    "missing_statement_table",
    "incomplete_content",
    "invalid_json",
    "invalid_output",
    "truncated",
}
RETRYABLE = {"connect", "rate_limit"} | CONTENT_ERRORS


def rejection(exc):
    if isinstance(exc, OcrError):
        return exc
    if isinstance(exc, ValidationError):
        return OcrError("schema")
    code = str(exc)
    if code in {
        "missing_rows_or_columns",
        "inconsistent_column_count",
        "missing_row",
        "duplicate_table",
    }:
        code = "table_structure"
    elif code in {"truncated_output", "unexpected_empty_page", "invalid_text_block"}:
        code = "incomplete_content"
    return OcrError(code if code in CONTENT_ERRORS else "quality")


MAX_TRIALS = 3
# All personal workspaces share the same Cloud replica and its raster memory budget.
CLOUD_PAGE_LIMIT = 4
CLOUD_PAGE_SLOTS = threading.BoundedSemaphore(CLOUD_PAGE_LIMIT)
CLOUD_ERRORS = {
    "ai_disabled": "OCR có phí đang tắt. Bạn vẫn có thể dùng PDF có lớp văn bản.",
    "budget": "Đã hết ngân sách. Kiểm tra ngân sách trước khi tiếp tục OCR.",
    "quota": "Đã hết hạn mức trang OCR. Kiểm tra hạn mức trước khi tiếp tục.",
    "permission": "Tài khoản không còn quyền OCR. Kiểm tra quyền trước khi tiếp tục.",
    "ocr_limit": "Đã tạm dừng. Kiểm tra hạn mức trang, ngân sách hoặc tác vụ OCR đang chạy.",
    "usage_unavailable": "Chưa thể đồng bộ hạn mức hoặc dữ liệu. Hãy thử lại sau.",
    "unknown_cost": "Có trang chưa rõ chi phí OCR. Tạm khóa gửi lại trang này để đối soát.",
}
STOP_CODES = {
    "permission",
    "ocr_limit",
    "ai_disabled",
    "unknown_cost",
    "usage_unavailable",
    "missing_key",
    "configuration",
    "budget",
    "authentication",
    "quota",
    "token_limit",
    "invalid_request",
}


def review_reason(page):
    """Only local, checkable signals. Never insert values from another page."""
    text = page["raw_text"]
    if re.search(r"[a-zA-Z][\u0400-\u04ff]|[\u0400-\u04ff][a-zA-Z]", text):
        return "mixed_script"
    form = re.search(r"\bB\s*0([1239])\s*[-–]?\s*DN\b", text[:600], re.I)
    if (
        form
        and "prose_with_form" not in page["warnings"]
        and page["statement_type"] != "B0" + form[1]
    ):
        return "form_conflict"
    if any(
        re.fullmatch(r"[-−]\s+\d{1,3}(?:[.,]\d{3})+", v.strip())
        for b in page["blocks"]
        if b["type"] == "table"
        for r in b["table"]["rows"]
        for v in r
    ):
        return "spaced_sign"
    return None


def numeric_grid(page):
    """Bind independent reads to row and column, including dashes and signs."""
    return [
        [
            [
                (j, v.strip())
                for j, v in enumerate(row)
                if re.fullmatch(r"[-+−–—()\d\s.,]+", v.strip())
            ]
            for row in b["table"]["rows"]
        ]
        for b in page["blocks"]
        if b["type"] == "table"
    ]


def inventory(page):
    form = page["statement_type"]
    table = any(x["type"] == "table" for x in page["blocks"])
    return dict(
        page=page["page"],
        statement_type=form,
        classification="notes" if form == "B09" else "financial_statement" if form else "other",
        description=page["raw_text"][:150],
        has_financial_table=table,
        has_notes_text=form == "B09",
        uncertainty=bool(page["warnings"]),
        selected=True,
        reason="full_document",
        method=page["model"],
        extraction_status="valid",
    )


class DocumentJobs:
    """The document file is the durable queue. One coordinator owns a bounded page pool."""

    def __init__(self, store, *, workers=None, publish=None):
        self.store = store
        self.workers = workers or int(os.getenv("DACNTT_OCR_CONCURRENCY", "4"))
        if not 1 <= self.workers <= 12:
            raise ValueError("DACNTT_OCR_CONCURRENCY must be 1..12")
        self.publish = publish
        self.personal = getattr(store, "personal", None)
        if self.personal:
            self.workers = min(CLOUD_PAGE_LIMIT, self.workers)
        self.api = Luna(store.root, cloud=self.personal is not None)
        self.wake = threading.Event()
        self.stop = threading.Event()
        self.pool = ThreadPoolExecutor(self.workers, thread_name_prefix="pdf-page")
        self.queue = []
        self.control_flag = threading.Event()
        self.active = None
        with store.lock:
            for identifier in store.identifiers():
                doc = store.load(identifier)
                if doc.get("stage") in BUSY:
                    for p in doc["pages"]:
                        if p.get("sending"):
                            p.update(state="uncertain", error="interrupted_request")
                    if self.personal:
                        self._state(doc, "paused")
                        continue
                    if self._halt(doc):
                        continue
                    self._state(doc, "queued")
                    self.queue.append(identifier)
                elif not doc.get("stage") and (doc.get("job") or {}).get("state") in (
                    "queued",
                    "processing",
                ):
                    doc["state"] = "interrupted"
                    doc["job"].update(state="interrupted", error="application_interrupted")
                    store.save(doc)
                elif doc.get("stage") == "uploaded" and not self.personal:
                    self.submit(identifier, doc["metadata_revision"], str(uuid4()))
        self.worker = threading.Thread(target=self._loop, name="document-coordinator", daemon=True)
        self.worker.start()

    def close(self):
        if self.stop.is_set():
            return
        self.stop.set()
        self.control_flag.set()
        self.wake.set()
        self.worker.join()
        self.pool.shutdown()
        self.api.close()

    def _state(self, doc, stage, phase=None, error=None):
        doc.update(
            stage=stage,
            qa_ready=stage == "ready",
            state={
                "ready": "completed",
                "needs_confirmation": "needs_metadata",
                "indexing": "processing",
                "paused": "interrupted",
                "cancelled": "interrupted",
            }.get(stage, stage),
        )
        job = doc["job"]
        job.update(
            state=doc["state"],
            updated_at=now(),
            revision=job["revision"] + 1,
            error=dict(
                code=error,
                message=CLOUD_ERRORS.get(error, "Chưa xử lý xong tài liệu."),
                retryable=not self.personal or error != "unknown_cost",
            )
            if error
            else None,
        )
        changed = phase and phase != job.get("phase")
        if phase:
            if changed:
                job.setdefault("phase_times", {})[phase] = job["updated_at"]
            job["phase"] = phase
        job["page_errors"] = [
            dict(
                pdf_page=p["pdf_page"],
                code=p["error"],
                phase="extraction",
                retryable=not p.get("exhausted") and (not self.personal or not p.get("sending")),
            )
            for p in doc["pages"]
            if p.get("error")
        ]
        job["progress"] = {
            "extraction": dict(
                completed_pages=sum(p["state"] in ("completed", "cached") for p in doc["pages"]),
                selected_pages=doc["page_count"],
            )
        }
        doc["_attempts"][job["id"]]["job"] = deepcopy(job)
        if stage in {"failed", "partial", "paused", "cancelled"}:
            restore_partial(doc)
        self.store.save(doc)
        if changed and stage in BUSY:
            listeners = self.store.phase_listeners.get(doc["id"])
            if listeners:
                snapshot = deepcopy(self.store.public(doc))
                for notify in tuple(listeners):
                    notify(snapshot)

    def _enqueue(self, doc, phase=None):
        # Commit a resumable checkpoint before acknowledging a new job or a retry.
        identifier = doc["id"]
        previous = self.store.load(identifier) if self.personal else None
        self._state(doc, "queued", phase)
        if self.personal:
            try:
                self.personal.snapshot(identifier, metadata_only=True)
            except HTTPException:
                # A rejected retry must not clear an uncertain page locally.
                self.store.save(previous)
                raise
        self.queue.append(identifier)
        self.wake.set()

    def submit(self, identifier, revision, key, operation="extract", *, only_page=None):
        if self.personal and not self.personal.data.jobs_enabled:
            fail(403, "jobs_disabled", "Tạm dừng xử lý tài liệu.")
        with self.store.lock:
            doc = self.store.load(identifier)
            for attempt in doc["_attempts"].values():
                if attempt["key"] == key:
                    if attempt["revision"] != revision:
                        fail(409, "metadata_revision_conflict", "Thông tin đã đổi.")
                    return attempt["job"], 200
            if revision != doc["metadata_revision"]:
                fail(409, "metadata_revision_conflict", "Thông tin đã đổi.")
            if doc.get("stage") in BUSY:
                fail(409, "job_active", "Đang xử lý tài liệu.")
            # Metadata confirmation must not turn a cache-only publication into paid OCR.
            cache_only = operation == "partial" or (
                operation == "extract" and bool((doc.get("job") or {}).get("cache_only"))
            )
            can_recover = operation == "recover" and any(
                not p.get("sending")
                and p["state"] not in ("uncertain", "completed", "cached")
                and not p.get("exhausted")
                for p in doc.get("pages", [])
            )
            if (
                not cache_only
                and not can_recover
                and any(p.get("sending") or p["state"] == "uncertain" for p in doc.get("pages", []))
            ):
                fail(
                    409,
                    "unknown_cost",
                    "Có trang chưa rõ chi phí. Hãy kiểm tra trước khi tiếp tục.",
                )
            if doc.get("qa_ready") and operation not in {"reprocess", "recover"}:
                return doc["job"], 200
            if not doc.get("stage") and doc.get("latest_result") and operation != "reprocess":
                fail(409, "saved_version", "Đã có phiên dữ liệu. Chọn xử lý lại nếu cần.")
            # Metadata confirmation and cache-only publication can issue new snapshot IDs.
            # Keep the upload's processing identity until an explicit cancel or replacement.
            previous = doc.get("job") or {}
            if operation == "reprocess":
                doc["_processing_attempt"] = str(uuid4())
            attempt = doc.setdefault("_processing_attempt", previous.get("id", str(uuid4())))
            job = dict(
                id=attempt if attempt not in doc["_attempts"] else str(uuid4()),
                operation="extract",
                metadata_revision=revision,
                revision=0,
                started_at=now(),
                concurrency=self.workers,
                recheck=operation == "reprocess",
                cache_only=cache_only,
                recovering=operation == "recover",
                only_page=only_page,
            )
            doc["job"] = job
            doc["_attempts"][job["id"]] = dict(key=key, revision=revision)
            doc["pages"] = doc.get("pages") or [
                dict(pdf_page=n, state="pending") for n in range(1, doc["page_count"] + 1)
            ]
            if only_page is not None:
                item = doc["pages"][only_page - 1]
                item.update(state="pending", sending=False)
                if item.get("error") == "cache_invalid":
                    item["error"] = None
            if not doc.get("coverage", {}).get("partial"):
                doc["latest_result"] = None
                doc.pop("coverage", None)
            self._enqueue(doc, "inspection")
            return job, 202

    def control(self, identifier, action, page=None):
        if (
            action not in ("pause", "cancel")
            and self.personal
            and not self.personal.data.jobs_enabled
        ):
            fail(403, "jobs_disabled", "Tạm dừng xử lý tài liệu.")
        with self.store.lock:
            doc = self.store.load(identifier)
            stage = doc.get("stage")
            if (
                action in ("pause", "cancel")
                and stage == "indexing"
                and doc["state"] == "completed"
            ):
                fail(409, "finalizing", "Đang công bố kết quả.")
            if action in ("pause", "cancel"):
                if stage not in BUSY and not (stage == "paused" and action == "cancel"):
                    fail(409, "inactive", "Tài liệu không chạy.")
                if action == "cancel":
                    doc["_processing_attempt"] = str(uuid4())
                if self.active == identifier:
                    self.control_flag.set()
                    doc["job"]["stop_requested"] = action
                    self.store.save(doc)
                    if self.personal:
                        self.personal.snapshot(identifier, metadata_only=True)
                else:
                    if identifier in self.queue:
                        self.queue.remove(identifier)
                    self._state(doc, "paused" if action == "pause" else "cancelled")
                    if self.personal:
                        self.personal.snapshot(identifier, metadata_only=True)
            elif self.personal and stage == "uploaded" and action == "resume":
                self.submit(identifier, doc["metadata_revision"], str(uuid4()))
            elif action == "partial":
                valid = len(verified_rows(doc))
                if (
                    page is not None
                    or stage not in {"partial", "failed", "paused", "cancelled"}
                    or not 0 < valid < doc["page_count"]
                ):
                    fail(409, "invalid_state", "Chưa thể sử dụng một phần tài liệu.")
                self.submit(identifier, doc["metadata_revision"], str(uuid4()), "partial")
            elif action == "reprocess":
                if any(p.get("sending") for p in doc.get("pages", [])):
                    fail(
                        409,
                        "unknown_cost",
                        "Có trang chưa rõ chi phí. Hãy kiểm tra trước khi tiếp tục.",
                    )
                operation = "recover" if doc.get("coverage", {}).get("partial") else "reprocess"
                self.submit(identifier, doc["metadata_revision"], str(uuid4()), operation)
            else:
                recovering = doc.get("coverage", {}).get("partial")
                if (
                    not stage
                    or stage in BUSY | {"needs_confirmation"}
                    or (stage == "ready" and not recovering)
                ):
                    fail(409, "invalid_state", "Chưa thể tiếp tục phiên này.")
                if page is not None:
                    if page < 1 or page > len(doc["pages"]):
                        fail(404, "page", "Không có trang này.")
                    item = doc["pages"][page - 1]
                    if action != "retry" or item["state"] not in ("failed", "uncertain"):
                        fail(409, "invalid_page", "Chỉ thử lại trang có lỗi.")
                    if self.personal and (item["state"] == "uncertain" or item.get("sending")):
                        fail(409, "unknown_cost", CLOUD_ERRORS["unknown_cost"])
                    if item.get("exhausted"):
                        fail(
                            409,
                            "strategies_exhausted",
                            "Đã hết cách phục hồi an toàn cho trang này.",
                        )
                    if item.get("error") == "cache_invalid":
                        bad = safe_path(
                            self.store.directory(identifier), "pages", STRATEGY, f"{page}.json"
                        )
                        if bad.exists():
                            bad.rename(bad.with_suffix(f".{uuid4().hex}.invalid"))
                        item["error"] = None
                    item.update(state="pending", sending=False)
                if recovering:
                    # Never rewrite the pinned index, even for a one-page retry.
                    self.submit(
                        identifier,
                        doc["metadata_revision"],
                        str(uuid4()),
                        "recover",
                        only_page=page,
                    )
                else:
                    doc["job"].pop("stop_requested", None)
                    doc["job"]["only_page"] = page
                    if action == "retry":
                        doc["job"]["cache_only"] = False
                    self._enqueue(doc)
            return self.store.public(self.store.load(identifier))

    def _loop(self):
        while not self.stop.is_set():
            with self.store.lock:
                identifier = self.queue.pop(0) if self.queue else None
                if not identifier:
                    self.wake.clear()
                self.active = identifier
                self.control_flag.clear()
            if not identifier:
                self.wake.wait(timeout=1)
                continue
            previous = self.store.load(identifier)
            current_id = previous["job"]["id"]
            try:
                persisted = self._run(identifier)
                if self.personal and not persisted:
                    self.personal.snapshot(identifier)
            except Exception as exc:
                with self.store.lock:
                    doc = self.store.load(identifier)
                    if doc["job"]["id"] == current_id:
                        if previous.get("coverage", {}).get("partial"):
                            for field in ("latest_result", "_index", "coverage"):
                                doc[field] = previous[field]
                        self._state(
                            doc,
                            "failed",
                            error=(
                                "usage_unavailable"
                                if isinstance(exc, HTTPException)
                                else doc["job"]["phase"] + "_" + type(exc).__name__
                            ),
                        )
            finally:
                with self.store.lock:
                    self.active = None

    def _run(self, identifier):
        store = self.store
        started = time.perf_counter()
        with store.lock:
            doc = store.load(identifier)
            job = doc["job"]
            attempt = job["id"]
            self._state(doc, "processing", "inspection")
        path = store.file(identifier)
        content = doc["content_id"]
        with path.open("rb") as stream:
            if "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest() != content:
                raise ValueError("pdf_content_changed")
        cache = safe_path(store.directory(identifier), "pages", STRATEGY)
        cache.mkdir(parents=True, exist_ok=True)
        blocked = threading.Event()

        def stopped():
            return self.control_flag.is_set() or self.stop.is_set()

        deferred = []
        sending = {}
        paid = False
        error = None

        def reserve(number, call):
            if not paid or not self.personal.enabled:
                raise OcrError("ai_disabled")
            if blocked.is_set() or stopped():
                raise OcrError("provider_paused")
            # A fresh reservation for each actual HTTP send, including every retry.
            request = f"ocr:{identifier}:{number}:{uuid4()}"
            ceiling, *_ = self.api.ledger.request_usage(call)
            data = self.personal.data
            try:
                reserved = data.reserve(request, "ocr", 1, ceiling, budget=self.personal.budget)
            except HTTPException as exc:
                code = getattr(exc, "limit_code", None) or {
                    403: "permission",
                    409: "unknown_cost",
                    429: "ocr_limit",
                }.get(exc.status_code)
                raise OcrError(code or "usage_unavailable") from None
            if not reserved:
                raise OcrError("usage_unavailable")
            sending[number] = (request, call)
            self.personal.snapshot(identifier, metadata_only=True)
            if blocked.is_set() or stopped():
                raise OcrError("provider_paused")
            try:
                data.authorize("ocr", request)
            except HTTPException as exc:
                raise OcrError(
                    "permission" if exc.status_code == 403 else "usage_unavailable"
                ) from None

        def settle(number, completed):
            request, call = sending.pop(number)
            _, cost, tokens, sent = self.api.ledger.request_usage(call)
            status = "completed" if completed else "failed" if sent else "cancelled"
            if cost is None:
                status = "unknown"
            if not self.personal.data.settle(
                request, cost, status=status, tokens=tokens, units=int(sent)
            ):
                raise OcrError("usage_unavailable")

        def update(number, **fields):
            with store.lock:
                current = store.load(identifier)
                if current["job"]["id"] != attempt:
                    raise OcrError("cancelled")
                current["pages"][number - 1].update(fields)
                phase = "extraction" if fields.get("state") in {"extracting", "cached"} else None
                self._state(current, current["stage"], phase)
                if not self.personal:
                    return
                try:
                    if "request" in fields:
                        reserve(number, fields["request"])
                    elif number in sending and fields.get("state") in {
                        "completed",
                        "failed",
                        "retry",
                        "uncertain",
                    }:
                        completed = fields["state"] == "completed"
                        # Persist the validated cache before marking the page billable as complete.
                        # A crash before settlement leaves a retained reservation, never a resend.
                        if completed:
                            self.personal.snapshot(identifier)
                        settle(number, completed)
                except OcrError:
                    raise
                except Exception:
                    raise OcrError("usage_unavailable") from None

        def page_work(row):
            nonlocal error
            n = row["pdf_page"]
            if self.personal:
                while not CLOUD_PAGE_SLOTS.acquire(timeout=0.2):
                    if stopped() or blocked.is_set():
                        return None
            try:
                if self.personal and (stopped() or blocked.is_set()):
                    return None
                return self._extract(
                    path,
                    cache,
                    content,
                    row,
                    job.get("only_page"),
                    update,
                    stopped,
                    blocked,
                    job.get("recheck", False) and not self.personal,
                    defer_vision=job.get("cache_only", False)
                    or (self.personal is not None and not paid),
                )
            except OcrError as exc:
                if exc.code == "needs_vision":
                    update(n, state="pending")
                    deferred.append(row)
                    return None
                if exc.code in STOP_CODES:
                    if self.personal and not error:
                        error = exc.code
                    blocked.set()
                if exc.code in ("timeout", "network", "unknown_cost"):
                    update(n, state="uncertain", error=exc.code, sending=True)
                elif exc.code != "cancelled":
                    update(n, state="failed", error=exc.code, sending=False)
            except Exception as exc:
                pending_call = store.load(identifier)["pages"][n - 1].get("sending", False)
                update(
                    n,
                    state="uncertain" if pending_call else "failed",
                    error=type(exc).__name__,
                    sending=pending_call,
                )
            finally:
                if self.personal:
                    CLOUD_PAGE_SLOTS.release()
            return None

        pages = {}

        def process(rows):
            pending = iter(rows)
            futures = {}
            while True:
                while (
                    len(futures) < self.workers
                    and not stopped()
                    and not (paid and blocked.is_set())
                ):
                    row = next(pending, None)
                    if row is None:
                        break
                    futures[self.pool.submit(page_work, row)] = row["pdf_page"]
                if not futures:
                    break
                for future in wait(futures, return_when=FIRST_COMPLETED).done:
                    n = futures.pop(future)
                    try:
                        page = future.result()
                    except Exception:
                        blocked.set()
                        if futures:
                            wait(futures)
                        raise
                    if page:
                        pages[n] = page

        selected = verified_rows(doc) if job.get("cache_only") else doc["pages"]
        if job.get("recovering"):
            selected = [r for r in selected if not r.get("sending") and r["state"] != "uncertain"]
        process(selected)
        if deferred and not job.get("cache_only") and not stopped() and not blocked.is_set():
            if not self.personal.enabled:
                error = "ai_disabled"
            else:
                with store.lock:
                    current = store.load(identifier)
                    current["job"]["vision_pages"] = len(deferred)
                    self._state(current, "processing", "extraction")
                paid = True
                process(deferred)
        with store.lock:
            doc = store.load(identifier)
            if self._halt(doc):
                return
            self._state(doc, "processing", "validation")
            ordered = [pages[i] for i in sorted(pages)]
            if error:
                for row in doc["pages"]:
                    if row["state"] == "extracting" and not row.get("sending"):
                        row.update(state="failed", error=error)
            expected = len(selected) if job.get("cache_only") else doc["page_count"]
            if job.get("recovering") and set(doc["coverage"]["verified_pages"]) < pages.keys():
                # Explicit opt-in already exists. Publish only a strict superset of the old pin.
                expected = len(verified_rows(doc))
            if error or not pages or len(pages) != expected:
                self._state(
                    doc,
                    "paused"
                    if error in {"ocr_limit", "budget", "quota"}
                    else "partial"
                    if pages
                    else "failed",
                    error=error or "incomplete_pages",
                )
                return
            self._state(doc, "processing", "metadata")
            if not doc["metadata"]["accepted"]:
                doc["metadata"]["suggestions"] = metadata_for(ordered, content)
                if not store.auto_accept(doc):
                    self._state(doc, "needs_confirmation")
                    return
            metadata = doc["metadata"]["values"]
            job = doc["job"]
            job["metadata_revision"] = doc["metadata_revision"]
            self._state(doc, "indexing", "canonical")
        alias = filing_alias(identifier, metadata)
        for p in ordered:
            p["document_id"] = alias
            p.pop("prediction")

        def progress(name):
            with store.lock:
                current = store.load(identifier)
                self._state(current, "indexing", name)

        result = build_document_index(store, identifier, attempt, metadata, ordered, progress)
        with store.lock:
            doc = store.load(identifier)
            if self._halt(doc):
                return
            saved = dict(
                document_id=identifier,
                attempt_id=attempt,
                metadata_revision=doc["metadata_revision"],
                metadata=metadata,
                config=STRATEGY,
                model=MODEL,
                created_at=job["started_at"],
                snapshot_revision=1,
                inventory=list(map(inventory, ordered)),
                items=result["items"],
                records=[],
                invalid_pages=[
                    dict(pdf_page=n, issues=["missing_ocr"])
                    for n in result["coverage"].get("missing_pages", [])
                ],
                notes={},
            )
            target = snapshot_path(store, doc, attempt)
            target.parent.mkdir(parents=True, exist_ok=True)
            atomic_json(target, saved)
            doc["latest_result"] = dict(
                attempt_id=attempt, metadata_revision=doc["metadata_revision"]
            )
            doc["_index"] = {k: v for k, v in result.items() if k != "items"}
            if "partial" in result["coverage"]:
                doc["coverage"] = {
                    key: result["coverage"][key]
                    for key in ("total_pages", "verified_pages", "missing_pages", "partial")
                }
                doc["_attempts"][attempt]["coverage"] = doc["coverage"]
            doc["job"]["timings_ms"] = result.get("timings_ms", {})
            doc["job"]["elapsed_ms"] = round(1000 * (time.perf_counter() - started))
            if self.publish:
                # Make only the pinned graph visible. Chat remains gated until publication.
                doc["state"] = "completed"
                doc["_attempts"][attempt]["job"]["state"] = "completed"
            self.store.save(doc)
        if self.publish:
            self.publish(identifier, attempt)
        with store.lock:
            doc = store.load(identifier)
            if not self._halt(doc):
                self._state(doc, "ready", "ready")
                if self.personal:
                    # No waiting QA can see a released pin before its durable snapshot.
                    try:
                        self.personal.snapshot(identifier)
                        return True
                    except Exception:
                        self._state(doc, "failed", error="usage_unavailable")
                        raise

    def _halt(self, doc):
        action = doc["job"].get("stop_requested")
        if action:
            self._state(doc, "paused" if action == "pause" else "cancelled")
            return True
        return self.stop.is_set()

    def _extract(
        self,
        path,
        cache,
        content,
        row,
        only,
        update,
        stopped,
        blocked,
        recheck=False,
        *,
        defer_vision=False,
    ):
        n = row["pdf_page"]
        key = digest([content, n, STRATEGY])
        file = safe_path(cache, str(n) + ".json")
        prior = None
        if file.exists():
            try:
                entry = json.loads(file.read_bytes())
                page = entry["page"]
                if (
                    entry["key"] != key
                    or page["page"] != n
                    or page["document_id"] != content
                    or page["status"] != "accepted"
                    or digest(page) != entry["sha256"]
                    or entry["method"] not in {"vision", "native", "blank"}
                ):
                    raise OcrError("cache_invalid")
            except (ValueError, TypeError, KeyError):
                raise OcrError("cache_invalid") from None
            reason = review_reason(page) if recheck else None
            previous = page.get("recovery", {})
            if previous and (
                reason != "mixed_script" or previous.get("prompt") == digest(REVIEW_PROMPT)
            ):
                reason = None
            if not reason:
                update(
                    n,
                    state="cached",
                    method=entry["method"],
                    error=None,
                    sending=False,
                    warnings=page["warnings"],
                )
                return page
            if only and only != n:
                return None
            prior = page
        if row["state"] in ("completed", "cached") and not file.exists():
            update(n, state="uncertain", error="cache_missing", sending=True)
            return None
        if row.get("sending") or row["state"] == "uncertain":
            update(n, state="uncertain", error="interrupted_request")
            return None
        if row.get("error") == "cache_invalid" or (only and only != n):
            return None
        if row.get("exhausted"):
            return None
        attempts = list(row.get("attempts", []))
        cause = row.get("error") or (attempts[-1]["error"] if attempts else None)
        started = time.perf_counter()
        update(n, state="rendering", error=None)
        info = inspect_page(path, n, 150)
        method = info["route"]
        metrics = dict(inspection=round((time.perf_counter() - started) * 1000))
        update(n, state="extracting", method=method, reason=info["reason"])
        reverse_prose = False
        grid = cause in CONTENT_ERRORS and row.get("dpi") == 200
        recovery = prior is not None or grid or cause in CONTENT_ERRORS
        for trial in range(MAX_TRIALS):
            if stopped():
                raise OcrError("cancelled")
            rotate = False
            attempt = prediction = None
            try:
                png = None
                if method == "vision":
                    if defer_vision:
                        raise OcrError("needs_vision")
                    if blocked.is_set():
                        raise OcrError("provider_paused")

                    dpi = 200 if recovery else 150
                    if reverse_prose or (
                        recovery and prior and prior["geometry"].get("dpi", 0) >= dpi
                    ):
                        dpi = 250
                    t = time.perf_counter()
                    if recovery:
                        info = dict(inspect_page(path, n, dpi), route="vision")
                    rotate = reverse_prose or bool(
                        prior
                        and review_reason(prior) == "form_conflict"
                        and not numeric_grid(prior)
                    )
                    if rotate:
                        # An unrecognised form on a prose scan may be upside down.
                        # Try reversed reading orientation, never reuse coordinates in this frame.
                        png = render_page(path, n, dpi, rotation=180)
                        info["geometry"]["ocr_rotation"] = 180
                    else:
                        png = render_page(path, n, dpi)
                    metrics["render"] = round((time.perf_counter() - t) * 1000)
                    detail = "original" if recovery else "high"
                    strategy = (
                        "reverse"
                        if rotate
                        else "grid"
                        if grid
                        else "review"
                        if recovery
                        else "standard"
                    )
                    extra = (REVIEW_PROMPT if recovery else "") + (GRID_PROMPT if grid else "")
                    fingerprint = digest(
                        [content, n, STRATEGY, dpi, 180 if rotate else 0, detail, extra]
                    )
                    if any(
                        a["fingerprint"] == fingerprint
                        and a["error"]
                        in CONTENT_ERRORS
                        | {"conflicting_cells", "form_conflict", "mixed_script", "spaced_sign"}
                        for a in attempts
                    ):
                        raise OcrError("strategies_exhausted")
                    attempt = dict(
                        strategy=strategy, fingerprint=fingerprint, reason=cause, error=None
                    )
                    update(n, state="extracting", dpi=dpi, retries=trial, method=method)
                    t = time.perf_counter()
                    raw = self.api.read(
                        content,
                        n,
                        png,
                        detail,
                        SCHEMA,
                        grid=grid,
                        cancelled=lambda: stopped() or blocked.is_set(),
                        before_send=lambda call, attempt=attempt: update(
                            n, sending=True, request=call, attempts=attempts + [attempt]
                        ),
                    )
                    metrics["vision"] = round((time.perf_counter() - t) * 1000)
                    atomic_json(
                        cache / f"{n}-{uuid4().hex}.raw.json",
                        dict(
                            key=key,
                            dpi=dpi,
                            rotation=180 if rotate else 0,
                            prompt=digest(extra) if recovery else VERSION,
                            prediction=raw,
                        ),
                    )
                    prediction = Prediction.model_validate(raw)
                else:
                    prediction = native_prediction(info)
                update(n, state="validating")
                t = time.perf_counter()
                page = refined_page(
                    prediction.content,
                    document_id=content,
                    page=n,
                    model=MODEL if method == "vision" else method,
                    prompt_version=VERSION,
                    inspection=info,
                    statement_type=prediction.statement_type,
                    image_png=None if info["geometry"].get("ocr_rotation") else png,
                )
                if "missing_statement_table" in page["warnings"]:
                    raise ValueError("missing_statement_table")
                page["prediction"] = prediction.model_dump(exclude={"content"})
                issue = review_reason(page)
                if issue and prior is None:
                    if trial < MAX_TRIALS - 1:
                        prior = page
                        recovery = True
                        method = "vision"
                        cause = issue
                        if attempt:
                            attempt["error"] = issue
                            attempts.append(attempt)
                        update(n, state="retry", error=issue, sending=False, attempts=attempts)
                        continue
                    if issue not in page["warnings"]:
                        page["warnings"].append(issue)
                if prior:
                    reason = review_reason(prior)
                    original = digest(prior)
                    atomic_json(cache / f"{n}-{original}.previous.json", prior)
                    if numeric_grid(page) != numeric_grid(prior):
                        # A disputed sign must never create a new usable financial fact.
                        if reason != "spaced_sign":
                            raise OcrError("conflicting_cells")
                        page = deepcopy(prior)
                        page["warnings"].append("conflicting_sign")
                    if issue and issue not in page["warnings"]:
                        page["warnings"].append(issue)
                    page["recovery"] = dict(
                        reason=reason, prior_sha256=original, dpi=dpi, prompt=digest(REVIEW_PROMPT)
                    )
                metrics["validation"] = round((time.perf_counter() - t) * 1000)
                atomic_json(file, dict(key=key, page=page, method=method, sha256=digest(page)))
                update(
                    n,
                    state="completed",
                    error=None,
                    sending=False,
                    warnings=page["warnings"],
                    timings_ms=metrics,
                    attempts=attempts + ([attempt] if attempt else []),
                    exhausted=False,
                )
                return page
            except (OcrError, ValueError, ValidationError) as exc:
                error = rejection(exc)
                cause = error.code
                if attempt and (cause not in STOP_CODES or cause == "unknown_cost"):
                    attempt["error"] = cause
                    attempts.append(attempt)
                terminal = cause not in RETRYABLE or trial == MAX_TRIALS - 1 or error.delay > 120
                if cause in CONTENT_ERRORS:
                    tables = prediction and any(
                        b.kind == "table" for b in prediction.content.blocks
                    )
                    if recovery:
                        if (
                            cause == "uncertain_block"
                            and prediction
                            and not tables
                            and not prediction.statement_type
                            and not rotate
                        ):
                            reverse_prose = True
                        elif (
                            not grid
                            and not rotate
                            and (tables or cause in {"table_structure", "missing_statement_table"})
                        ):
                            grid = True
                        else:
                            terminal = True
                    elif tables or cause in {"table_structure", "missing_statement_table"}:
                        grid = True
                    recovery = True
                    method = "vision"
                if terminal:
                    update(
                        n,
                        attempts=attempts,
                        exhausted=cause
                        in CONTENT_ERRORS | {"strategies_exhausted", "conflicting_cells"},
                    )
                    raise error from None
                update(n, state="retry", error=cause, sending=False, attempts=attempts)
                if self.control_flag.wait(max(error.delay, 2**trial + random.random())):
                    raise OcrError("cancelled") from None
