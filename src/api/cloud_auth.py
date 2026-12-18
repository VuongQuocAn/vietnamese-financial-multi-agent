"""Only a verified Supabase identity can select a private FinTrace workspace."""

import asyncio
import base64
import hashlib
import json
import os
import re
import time
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

import httpx
from fastapi import FastAPI, HTTPException
from starlette.datastructures import Headers, MutableHeaders, QueryParams
from starlette.responses import FileResponse, JSONResponse, RedirectResponse

from .ai_access import access_routes
from .personal_workspace import Workspace


class MinuteLimits:
    """Per worker, separate from the durable AI ledger. Streams count only at open."""

    def __init__(self):
        self.counts = {}
        self.minute = None

    def check(self, category, actor, limit):
        minute = int(time.monotonic() // 60)
        if self.minute != minute:
            self.counts.clear()
            self.minute = minute
        key = category, actor
        self.counts[key] = self.counts.get(key, 0) + 1
        if self.counts[key] > limit:
            raise HTTPException(429, "Quá nhiều thao tác. Hãy thử lại sau một phút.")


async def identity(client, header):
    if not header:
        return None
    invalid = HTTPException(401, "Phiên không hợp lệ hoặc đã hết hạn. Hãy đăng nhập lại.")
    try:
        scheme, token = header.split()
        _, body, _ = token.split(".")
        claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        owner = str(UUID(claims["sub"]))
        if (
            scheme.lower() != "bearer"
            or claims["iss"] != str(client.base_url).rstrip("/") + "/auth/v1"
            or claims["aud"] != "authenticated"
            or claims["role"] != "authenticated"
            or int(claims["exp"]) <= time.time()
        ):
            raise invalid
        # A local decode can only reject. Auth verifies the signature and current user.
        result = await client.get("/auth/v1/user", headers={"authorization": header})
        if result.status_code >= 500 or result.status_code == 429:
            raise HTTPException(503, "Chưa thể kết nối dịch vụ xác thực.")
        if not result.is_success or result.json()["id"] != owner:
            raise invalid
        return owner, int(claims["exp"])
    except httpx.HTTPError:
        raise HTTPException(503, "Chưa thể kết nối dịch vụ xác thực.") from None
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
        raise invalid from None


def public_seed(root, path):
    """Fail closed on a local or mixed database, even when the operator misconfigures storage."""
    import sqlite3

    from .document_store import DocumentStore

    catalog = json.loads((root / "configs/web-library.json").read_bytes())
    docs = DocumentStore(path / "documents-store")
    docs.public_ids = {p["document"] for p in catalog["pdfs"]}
    if set(docs.identifiers()) != docs.public_ids:
        raise RuntimeError("Cloud mode requires the separate web-library-v1 public seed")
    docs.remote_pdfs = {}
    for p in catalog["pdfs"]:
        doc = docs.load(p["document"])
        if (
            doc["filename"] != p["filename"]
            or doc["content_id"] != "sha256:" + p["sha256"]
            or not p["url"].startswith("https://owa.hnx.vn/ftp/")
            or not 0 < p["bytes"] <= 20 * 1024**2
        ):
            raise RuntimeError("Unexpected source in the public library")
        # Older development seeds can still contain a verified local original.
        path_pdf = docs.file(p["document"])
        if path_pdf.is_file():
            with path_pdf.open("rb") as pdf:
                if hashlib.file_digest(pdf, "sha256").hexdigest() != p["sha256"]:
                    raise RuntimeError("Unexpected file in the public library")
        docs.remote_pdfs[p["document"]] = p
    # Pin the five released turns, their events and attachments, never a local conversation.
    digest = hashlib.sha256()
    db = sqlite3.connect((path / "sessions.sqlite3").as_uri() + "?mode=ro", uri=True)
    try:
        for table in (
            "sessions",
            "runs",
            "events",
            "attachments",
            "report_sessions",
            "chat_uploads",
            "pinned_sessions",
        ):
            # The original release predates this empty table. Store initializes it on first boot.
            if (
                table == "pinned_sessions"
                and not db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
                ).fetchone()
            ):
                continue
            for row in db.execute(f"SELECT * FROM {table} ORDER BY rowid"):
                digest.update(json.dumps(row).encode())
    finally:
        db.close()
    if digest.hexdigest() != "11effecfd768da943a249c1b3c1dcde468fa05edd6755f85574d2c4f691475e7":
        raise RuntimeError("Expected a pristine FinTrace public replay database")
    return docs


async def source_pdf(item, scope, receive, send):
    """Relay a verified source only for the duration of this viewer request."""
    headers = Headers(scope=scope)
    viewer = QueryParams(scope["query_string"]).get("viewer") == "true"
    if not viewer and "range" not in headers:
        return await RedirectResponse(item["url"])(scope, receive, send)
    if "," in headers.get("range", ""):
        raise HTTPException(416, "Chỉ hỗ trợ một khoảng byte mỗi lần.")
    with TemporaryDirectory(prefix="ft-source-") as folder:
        path = Path(folder) / "source.pdf"
        digest = hashlib.sha256()
        try:
            async with (
                asyncio.timeout(24),
                httpx.AsyncClient(trust_env=False, timeout=15) as client,
            ):
                async with client.stream(
                    "GET", item["url"], headers={"Accept-Encoding": "identity"}
                ) as upstream:
                    if upstream.status_code != 200:
                        raise HTTPException(502, "Không mở được PDF từ HNX.")
                    with path.open("wb") as pdf:
                        async for block in upstream.aiter_raw(65536):
                            if pdf.tell() + len(block) > item["bytes"]:
                                raise HTTPException(409, "PDF khác bản công bố đã đối chiếu.")
                            digest.update(block)
                            pdf.write(block)
        except (httpx.HTTPError, TimeoutError):
            raise HTTPException(502, "Chưa kết nối được nguồn PDF của HNX.") from None
        if path.stat().st_size != item["bytes"] or digest.hexdigest() != item["sha256"]:
            raise HTTPException(409, "PDF khác bản công bố đã đối chiếu.")
        response = FileResponse(
            path,
            media_type="application/octet-stream" if viewer else "application/pdf",
            headers={"Cache-Control": "private, no-store", "Content-Location": item["url"]},
        )
        await response(scope, receive, send)


def cloud_app(root, assets, factory):
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
    seed = os.environ.get("FINTRACE_PUBLIC_LIBRARY")
    if not (
        seed
        and key
        and re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url)
        and os.environ.get("FINTRACE_SUPABASE_SECRET_KEY")
    ):
        raise RuntimeError("Missing FinTrace cloud configuration")
    path = Path(seed).resolve()
    guest = factory(root, path, assets, "0", guest=True)
    control = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    access_routes(control, guest)
    limits = MinuteLimits()
    readers = asyncio.Semaphore(3)
    private = {}
    locks = {}
    active = {}
    last_used = {}
    resources = {}

    async def reclaim():
        while True:
            await asyncio.sleep(60)
            for owner in list(private):
                if active.get(owner) or time.monotonic() - last_used.get(owner, 0) < 900:
                    continue
                async with locks[owner]:
                    if active.get(owner) or time.monotonic() - last_used.get(owner, 0) < 900:
                        continue
                    _, user = private[owner]
                    if await asyncio.to_thread(user.busy):
                        continue
                    private.pop(owner)
                    last_used.pop(owner, None)
                    active.pop(owner, None)
                    await resources.pop(owner).aclose()

    @asynccontextmanager
    async def lifespan(app):
        async with AsyncExitStack() as stack:
            public = await asyncio.to_thread(public_seed, root, path)
            await stack.enter_async_context(guest.router.lifespan_context(guest))
            app.state.client = await stack.enter_async_context(
                httpx.AsyncClient(base_url=url, headers={"apikey": key}, timeout=10)
            )
            app.state.public = public
            app.state.seed = guest.state.demo.store
            app.state.sessions = {r["id"] for r in app.state.seed.sessions()}
            app.state.runs = {r[0] for r in app.state.seed.db.execute("SELECT id FROM runs")}
            cleanup = asyncio.create_task(reclaim())
            try:
                yield
            finally:
                cleanup.cancel()
                await asyncio.gather(cleanup, return_exceptions=True)
                for entry in resources.values():
                    await entry.aclose()
                private.clear()
                resources.clear()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    async def workspace(owner):
        async with locks.setdefault(owner, asyncio.Lock()):
            if owner not in private:
                async with AsyncExitStack() as stack:
                    storage = Path(stack.enter_context(TemporaryDirectory(prefix="ft-")))
                    user = Workspace(owner, app.state.public, app.state.seed)
                    stack.callback(user.data.close)
                    target = factory(root, storage, assets, str(user.qa_cap), personal=user)
                    await stack.enter_async_context(target.router.lifespan_context(target))
                    resources[owner] = stack.pop_all()
                    private[owner] = (target, user)
            active[owner] = active.get(owner, 0) + 1
            return private[owner]

    async def dispatch(scope, receive, send):
        if scope["type"] != "http":
            return await send({"type": "websocket.close", "code": 1008})
        path = scope["path"].rstrip("/")
        method = scope["method"]
        started = False
        leased = None

        async def private_response(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                MutableHeaders(scope=message)["cache-control"] = "private, no-store"
            await send(message)

        try:
            if Headers(scope=scope).get("x-fintrace-mode", "cloud") != "cloud":
                raise HTTPException(503, "Chế độ web và API không khớp.")
            if not path.startswith("/api/") or "//" in path:
                raise HTTPException(404)
            auth = await identity(app.state.client, Headers(scope=scope).get("authorization"))
            write = method not in ("GET", "HEAD")
            graph = method == "POST" and re.fullmatch(r"/api/reports/[^/]+/[^/]+/graph", path)
            target = guest
            if not auth:
                limits.check("guest", (scope.get("client") or ("proxy",))[0], 1200)
                if (write and not graph) or path.split("/")[2] in ("account", "admin", "access"):
                    raise HTTPException(401, "Đăng nhập để sử dụng không gian cá nhân.")
            else:
                owner, scope["fintrace_expiry"] = auth
                parts = path.split("/")
                resource = parts[2]
                limits.check("account", owner, 1500)
                if resource in ("admin", "access"):
                    if write and resource == "access":
                        limits.check("access", owner, 8)
                    scope["fintrace_owner"] = owner
                    return await control(scope, receive, private_response)
                identifier = parts[3] if len(parts) > 3 else None
                if identifier and resource in (
                    "documents",
                    "sessions",
                    "runs",
                    "attachments",
                    "reports",
                ):
                    try:
                        identifier = str(UUID(identifier))
                    except ValueError:
                        raise HTTPException(404) from None
                if write and not graph:
                    if (
                        (resource == "sessions" and identifier in app.state.sessions)
                        or (
                            resource == "runs"
                            and (identifier in app.state.runs or path.endswith("/presentation"))
                        )
                        or (
                            resource in ("documents", "attachments")
                            and identifier in app.state.public.public_ids
                        )
                    ):
                        raise HTTPException(403, "Dữ liệu mẫu chỉ cho phép đọc.")
                target, user = await workspace(owner)
                leased = owner
                if write and not graph:
                    access = await asyncio.to_thread(user.data.access)
                    limits.check("write", owner, 90 if access["status"] == "approved" else 30)
                    upload = path == "/api/documents" or (
                        resource == "documents" and path.endswith("/metadata")
                    )
                    process = (
                        resource == "documents"
                        and path.endswith(
                            ("/process", "/resume", "/retry", "/reprocess", "/partial")
                        )
                    ) or (resource == "attachments" and path.endswith("/retry"))
                    question = (resource == "sessions" and path.endswith("/runs")) or (
                        resource == "runs" and path.endswith("/continue")
                    )
                    if (upload or process or question) and not user.data.jobs_enabled:
                        raise HTTPException(
                            403,
                            "Tạm dừng xử lý tài liệu và hỏi đáp. Bạn vẫn có thể xem ví dụ và lịch sử.",
                        )
                    if (upload or process) and not access["ocr_enabled"]:
                        raise HTTPException(403, "Bạn cần quyền tải lên và OCR.")
                    if question and not access["qa_enabled"]:
                        raise HTTPException(403, "Quyền hỏi đáp trực tiếp hiện không khả dụng.")
                run = (
                    identifier
                    if resource == "runs"
                    else QueryParams(scope["query_string"]).get("run")
                )
                if run:
                    try:
                        run = str(UUID(run))
                    except ValueError:
                        raise HTTPException(404) from None
                if run and run not in app.state.runs:
                    await asyncio.to_thread(user.load_run, run)
                if resource == "sessions" and identifier and identifier not in app.state.sessions:
                    await asyncio.to_thread(user.load_history, identifier)
            source = re.fullmatch(r"/api/documents/([^/]+)/(file|pages/\d+/thumbnail)", path)
            if source and method == "GET" and source[1] in app.state.public.public_ids:
                if source[2] != "file":
                    raise HTTPException(404, "Bản mẫu chỉ hiển thị trích dẫn.")
                if readers.locked():
                    raise HTTPException(429, "Đang tải nhiều báo cáo. Hãy thử lại sau.")
                limits.check("source_pdf", "all", 36)
                async with readers:
                    return await source_pdf(
                        app.state.public.remote_pdfs[source[1]], scope, receive, private_response
                    )
            await target(scope, receive, private_response)
        except HTTPException as error:
            if started:
                raise
            await JSONResponse({"detail": error.detail}, status_code=error.status_code)(
                scope, receive, private_response
            )

        finally:
            if leased:
                last_used[leased] = time.monotonic()
                active[leased] -= 1

    app.mount("/", dispatch)
    return app
