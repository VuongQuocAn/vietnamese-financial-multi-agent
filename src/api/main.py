"""HTTP composition for local PDF upload and metadata review (W-03)."""

import asyncio
import json
import os
import tempfile
import time
from collections import deque
from contextlib import asynccontextmanager, contextmanager, suppress
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import Field
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from ..document_processing.metadata_preflight import MetadataModel, MetadataValues
from ..document_processing.native_pdf import render_page
from .document_jobs import BUSY, DocumentJobs
from .document_store import DocumentError, DocumentStore, fail, safe_path
from .extraction_sessions import evidence_response, inventory_response, read_result, saved_pages
from .preflight_jobs import PreflightJobs


class MetadataPatch(MetadataModel):
    metadata_revision: int = Field(ge=0)
    confirmed: bool
    values: MetadataValues


class ProcessRequest(MetadataModel):
    operation: Literal["preflight", "extract"]
    metadata_revision: int = Field(ge=0)


@contextmanager
def exclusive_writer(store):
    """OS lock released on crash; prevents multiple workers writing one local store."""
    with safe_path(store.root, ".writer.lock").open("a+b") as stream:
        stream.seek(0, 2)
        if stream.tell() == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise RuntimeError("Document storage already has an active API writer") from None
        yield


class BodyLimit:
    """Enforce actual multipart bytes even without Content-Length/chunked requests."""

    def __init__(self, app, limit):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if (
            scope["type"] != "http"
            or scope["method"] != "POST"
            or scope["path"] != "/api/documents"
        ):
            return await self.app(scope, receive, send)
        count = 0

        async def bounded_receive():
            nonlocal count
            message = await receive()
            count += len(message.get("body", b""))
            if count > self.limit + 64 * 1024:
                fail(413, "upload_limit", "Tệp vượt giới hạn dung lượng upload.")
            return message

        return await self.app(scope, bounded_receive, send)


def create_app(
    *,
    storage_root=None,
    service=None,
    service_options=None,
    max_upload_bytes=None,
    max_pages=None,
    job_options=None,
    conversation_service=None,
    personal=None,
):
    upload_limit = max_upload_bytes or int(os.environ.get("WEB_MAX_UPLOAD_BYTES", 50 * 1024 * 1024))
    page_limit = max_pages or int(os.environ.get("WEB_MAX_PAGES", 200))
    root = Path(storage_root or os.environ.get("WEB_STORAGE_ROOT", "artifacts/web-demo-v1"))
    if upload_limit < 1 or page_limit < 1:
        raise ValueError("Invalid document limits")
    limits = dict(
        capacity=int(os.environ.get("WEB_PREFLIGHT_CAPACITY", 4)),
        batch_size=int(os.environ.get("WEB_PREFLIGHT_BATCH_SIZE", 4)),
        max_pages=int(os.environ.get("WEB_PREFLIGHT_MAX_PAGES", page_limit)),
        request_limit=int(os.environ.get("WEB_PREFLIGHT_REQUEST_LIMIT", 50)),
        dpi=int(os.environ.get("WEB_PREFLIGHT_DPI", 150)),
    )
    limits.update(job_options or {})
    if (
        not 1 <= limits["capacity"] <= 8
        or not 1 <= limits["batch_size"] <= 8
        or not 1 <= limits["max_pages"] <= page_limit
        or not 1 <= limits["request_limit"] <= 200
        or not 72 <= limits["dpi"] <= 200
    ):
        raise ValueError("Invalid preflight limits")

    @asynccontextmanager
    async def lifespan(app):
        store = DocumentStore(root, max_upload_bytes=upload_limit, max_pages=page_limit)
        with exclusive_writer(store):
            if personal:
                await run_in_threadpool(personal.restore_documents, store)
            if service is None:
                jobs = DocumentJobs(
                    store,
                    publish=lambda doc, attempt: getattr(app.state, "publish", lambda *_: None)(
                        doc, attempt
                    ),
                )
            else:
                jobs = PreflightJobs(store, service, **(service_options or {}), **limits)
            app.state.store, app.state.jobs = store, jobs
            try:
                yield
            finally:
                jobs.close()

    app = FastAPI(title="Financial AI API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(BodyLimit, limit=upload_limit)

    @app.exception_handler(DocumentError)
    async def document_error(request, error):
        return JSONResponse(
            status_code=error.status,
            content={
                "error": {
                    "code": error.code,
                    "message": error.message,
                    "retryable": error.status == 429,
                },
                "request_id": str(uuid4()),
            },
            headers={"Retry-After": "2"} if error.status == 429 else {},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, error):
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "invalid_request",
                    "message": "Dữ liệu yêu cầu không hợp lệ.",
                    "retryable": False,
                },
                "request_id": str(uuid4()),
            },
        )

    @app.middleware("http")
    async def local_boundary(request: Request, call_next):
        if request.method in ("POST", "PATCH", "DELETE"):
            origins = os.environ.get(
                "WEB_ALLOWED_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000"
            ).split(",")
            if (
                request.headers.get("origin")
                and request.headers["origin"] not in origins
                or request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": {
                            "code": "origin_rejected",
                            "message": "Origin không được phép.",
                            "retryable": False,
                        }
                    },
                )
        response = await call_next(request)
        if response.status_code == 200 and request.url.path.endswith("/thumbnail"):
            response.headers["Cache-Control"] = "private, max-age=3600"
        else:
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok", "service": "financial-ai-api"}

    @app.post("/api/documents", status_code=201)
    async def upload(request: Request):
        store, jobs = request.app.state.store, request.app.state.jobs
        form = None
        try:
            form = await request.form(max_files=1, max_fields=1)
            chat = form.get("turn")
            binder = getattr(request.app.state, "bind_chat_upload", None)
            if chat is not None and (not isinstance(chat, str) or not binder or len(chat) > 16000):
                fail(422, "invalid_turn", "Yêu cầu đính kèm không hợp lệ.")
            items = [(k, v) for k, v in form.multi_items() if k != "turn"]
            if len(items) != 1 or items[0][0] != "file" or not isinstance(items[0][1], UploadFile):
                fail(422, "invalid_upload", "Gửi đúng một tệp PDF trong field file.")
            file = items[0][1]
            if file.content_type not in ("application/pdf", "application/octet-stream"):
                fail(415, "not_pdf", "Chỉ chấp nhận tệp PDF.")
            descriptor, name = tempfile.mkstemp(prefix=".upload-", dir=safe_path(store.root))
            temporary = Path(name)
            try:
                with os.fdopen(descriptor, "wb") as output:
                    size = 0
                    while chunk := await file.read(1024 * 1024):
                        size += len(chunk)
                        if size > store.max_upload_bytes:
                            fail(413, "upload_limit", "Tệp vượt giới hạn dung lượng upload.")
                        output.write(chunk)
                if chat is None:
                    doc, created = await run_in_threadpool(
                        store.ingest_or_reuse, temporary, file.filename or "document.pdf"
                    )
                else:
                    doc, created = await run_in_threadpool(
                        binder, temporary, file.filename or "document.pdf", chat
                    )
            finally:
                temporary.unlink(missing_ok=True)
            try:
                if created:
                    await run_in_threadpool(jobs.submit, doc["id"], 0, str(uuid4()))
            except DocumentError as error:
                if error.status != 429:
                    raise
            run = doc.get("run")
            doc = await run_in_threadpool(store.load, doc["id"])
            content = store.public(doc)
            if run:
                content["run"] = run
            return JSONResponse(
                status_code=201,
                content=content,
                headers={"Location": f"/api/documents/{doc['id']}"},
            )
        finally:
            if form is not None:
                await form.close()

    @app.get("/api/documents")
    def documents(
        request: Request,
        library: Literal["all", "personal", "public"] = "all",
        offset: int = Query(0, ge=0),
        limit: int = Query(20, ge=1, le=100),
    ):
        store = request.app.state.store
        with store.lock:
            docs = [store.load(identifier) for identifier in store.visible(library)]
        docs.sort(key=lambda doc: (doc["created_at"], doc["id"]), reverse=True)
        items = []
        for doc in docs[offset : offset + limit]:
            item = {
                key: doc[key]
                for key in (
                    "id",
                    "filename",
                    "created_at",
                    "state",
                    "metadata_revision",
                    "latest_result",
                )
            }
            item.update(
                {
                    key: doc["metadata"]["values"][key] if doc["metadata"]["accepted"] else None
                    for key in ("company_name", "stock_ticker", "reporting_year")
                }
            )
            if "stage" in doc:
                item.update(
                    stage=doc["stage"],
                    qa_ready=doc["qa_ready"],
                    page_count=doc["page_count"],
                    coverage=doc.get("coverage"),
                )
            item.update(
                scope=store.scope(doc["id"]),
                size_bytes=doc.get("size_bytes", 0),
                display_name=doc.get("display_name") or doc["filename"],
            )
            items.append(item)
        return dict(items=items, total=len(docs), offset=offset, limit=limit)

    @app.get("/api/documents/{identifier}")
    def detail(identifier: str, request: Request):
        store = request.app.state.store
        doc = store.public(store.load(identifier))
        if doc["state"] in {"partial", "failed"} and doc.get("latest_result"):
            result = read_result(store, identifier, doc["latest_result"]["attempt_id"])
            doc["extraction_warnings"] = [
                {"page": row["source"]["page"]["page"], "issues": row["extraction"]["issues"]}
                for row in result["records"]
                if row["extraction"]["issues"]
            ]
        return doc

    @app.get("/api/documents/{identifier}/file")
    def original(identifier: str, request: Request, viewer: bool = False):
        if viewer:
            # PDF.js reads the original bytes itself. Avoid PDF download headers
            # that browser download managers can intercept (returning HTTP 204).
            return FileResponse(
                request.app.state.store.file(identifier),
                media_type="application/octet-stream",
            )
        return FileResponse(
            request.app.state.store.file(identifier),
            media_type="application/pdf",
            filename="document.pdf",
            content_disposition_type="inline",
        )

    @app.get("/api/documents/{identifier}/events")
    async def document_events(identifier: str, request: Request):
        store = request.app.state.store
        initial = await run_in_threadpool(store.load, identifier)

        async def stream():
            # Keep rapid phase boundaries while coalescing per-page updates. Never
            # retain history after the browser leaves or replay a stale animation.
            loop = asyncio.get_running_loop()
            phases = deque(maxlen=12)
            changed = asyncio.Event()

            def notify(snapshot):
                phases.append(snapshot)
                with suppress(RuntimeError):  # the browser or loop may already have closed
                    loop.call_soon_threadsafe(changed.set)

            listeners = store.phase_listeners.setdefault(identifier, set())
            listeners.add(notify)
            try:
                async for item in snapshots(phases, changed):
                    yield item
            finally:
                listeners.discard(notify)
                if not listeners:
                    store.phase_listeners.pop(identifier, None)

        async def snapshots(phases, changed):
            # Always send a fresh snapshot on reconnect, even after a replica restart.
            # Reading the stream never resumes processing or submits a new attempt.
            doc = initial
            previous = None
            reconnect_at = time.monotonic() + 180
            heartbeat_at = 0
            while time.time() < request.scope.get("fintrace_expiry", float("inf")):
                job = doc.get("job") or {}
                cursor = (
                    job.get("id"),
                    job.get("revision"),
                    job.get("stop_requested"),
                    doc.get("stage"),
                )
                now = time.monotonic()
                if previous != cursor:
                    data = json.dumps(store.public(doc), ensure_ascii=False)
                    yield f"data: {data}\n\n"
                    previous = cursor
                    heartbeat_at = now + 12
                if doc.get("stage") not in BUSY:
                    yield "event: finished\ndata: {}\n\n"
                    return
                if now >= reconnect_at:
                    yield "retry: 1200\n\n"
                    return
                if now >= heartbeat_at:
                    yield ": heartbeat\n\n"
                    heartbeat_at = now + 12
                if not phases:
                    try:
                        await asyncio.wait_for(changed.wait(), 0.35)
                    except TimeoutError:
                        pass
                    changed.clear()
                try:
                    if phases:
                        doc = phases.popleft()
                    else:
                        doc = await run_in_threadpool(store.load, identifier)
                        # A snapshot read may have waited behind the worker lock.
                        while (
                            phases
                            and phases[0]["job"]["id"] == doc["job"]["id"]
                            and phases[0]["job"]["revision"] <= doc["job"]["revision"]
                        ):
                            phases.popleft()
                except DocumentError:
                    yield "event: finished\ndata: {}\n\n"
                    return

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    @app.get("/api/documents/{identifier}/status")
    def status(identifier: str, request: Request):
        doc = request.app.state.store.load(identifier)
        return {key: doc[key] for key in ("metadata_revision", "state", "job")} | {
            "document_id": identifier
        }

    @app.patch("/api/documents/{identifier}/metadata")
    def patch_metadata(identifier: str, payload: MetadataPatch, request: Request):
        store = request.app.state.store
        with store.lock:
            doc = store.patch(
                identifier, payload.metadata_revision, payload.confirmed, payload.values
            )
            jobs = request.app.state.jobs
            if personal:
                personal.snapshot(identifier, metadata_only=True)
            if payload.confirmed and isinstance(jobs, DocumentJobs):
                jobs.submit(identifier, doc["metadata_revision"], str(uuid4()))
            return store.public(store.load(identifier))

    @app.post("/api/documents/{identifier}/processing/{action}")
    def control(
        identifier: str,
        action: Literal["pause", "resume", "cancel", "retry", "reprocess", "partial"],
        request: Request,
        pdf_page: int | None = Query(None, ge=1),
    ):
        return request.app.state.jobs.control(identifier, action, pdf_page)

    @app.get("/api/documents/{identifier}/pages/{pdf_page}/thumbnail")
    def thumbnail(identifier: str, pdf_page: int, request: Request):
        from io import BytesIO

        from PIL import Image

        store = request.app.state.store
        if not 1 <= pdf_page <= store.load(identifier)["page_count"]:
            fail(404, "page", "Trang không tồn tại.")
        with Image.open(BytesIO(render_page(store.file(identifier), pdf_page, 72))) as image:
            image.thumbnail((156, 196))
            buffer = BytesIO()
            image.convert("RGB").save(buffer, format="JPEG", quality=74)
        return Response(buffer.getvalue(), media_type="image/jpeg")

    @app.get("/api/documents/{identifier}/inventory")
    def inventory(identifier: str, request: Request, attempt_id: str):
        store = request.app.state.store
        result = read_result(store, identifier, attempt_id)
        return inventory_response(result, saved_pages(store, result))

    @app.get("/api/documents/{identifier}/evidence")
    def evidence(
        identifier: str,
        request: Request,
        attempt_id: str,
        statement: Literal["B01", "B02", "B03"] | None = None,
        page: int | None = Query(None, ge=1),
        offset: int = Query(0, ge=0),
        limit: int = Query(200, ge=1, le=500),
    ):
        store = request.app.state.store
        result = read_result(store, identifier, attempt_id)
        return evidence_response(
            result, statement, offset, limit, page, saved_pages(store, result) if page else None
        )

    @app.post("/api/documents/{identifier}/process")
    def process(
        identifier: str,
        payload: ProcessRequest,
        request: Request,
        idempotency_key: str = Header(alias="Idempotency-Key"),
    ):
        try:
            if UUID(idempotency_key).version != 4:
                raise ValueError
        except ValueError:
            fail(422, "invalid_idempotency_key", "Idempotency-Key phải là UUIDv4.")
        job, status_code = request.app.state.jobs.submit(
            identifier, payload.metadata_revision, idempotency_key, payload.operation
        )
        return JSONResponse(
            status_code=status_code,
            content=dict(document_id=identifier, job=job),
            headers={"Location": f"/api/documents/{identifier}/status"},
        )

    return app


app = create_app()
