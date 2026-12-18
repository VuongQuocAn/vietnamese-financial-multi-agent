"""Local document snapshots, one writer per API process; no dataset mutations."""

import hashlib
import json
import os
import re
import stat
import time
from datetime import UTC, datetime
from pathlib import Path
from threading import RLock
from uuid import UUID, uuid4

import pypdfium2 as pdfium

from ..core.persistence import atomic_json
from ..document_processing.metadata_preflight import (
    PDF_LOCK,
    MetadataValues,
    core_metadata_resolved,
    empty_suggestions,
)


def now():
    return datetime.now(UTC).isoformat()


def verified_rows(doc):
    return [
        row
        for row in doc.get("pages", [])
        if row["state"] in ("completed", "cached")
        and not row.get("sending")
        and not row.get("error")
    ]


def restore_partial(doc):
    """Only a previously released pin survives an interrupted recovery."""
    attempt = (doc.get("latest_result") or {}).get("attempt_id")
    pin = doc.get("_attempts", {}).get(attempt, {})
    if (
        attempt
        and attempt != doc["job"]["id"]
        and pin.get("job", {}).get("state") == "completed"
        and pin.get("coverage", {}).get("partial")
        and pin["coverage"] == doc.get("coverage")
    ):
        doc.update(stage="ready", qa_ready=True, state="completed")


class DocumentError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def fail(status, code, message):
    raise DocumentError(status, code, message)


def safe_path(root: Path, *parts):
    """Reject symlinks/junctions including ancestors and enforce resolved containment."""
    path = root.joinpath(*parts).absolute()
    for entry in (path, *path.parents):
        if entry.exists() or entry.is_symlink():
            info = entry.lstat()
            if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400:
                fail(500, "unsafe_storage", "Vị trí lưu trữ không an toàn.")
    if not path.resolve().is_relative_to(root.resolve()):
        fail(500, "unsafe_storage", "Vị trí lưu trữ không an toàn.")
    return path


class DocumentStore:
    def __init__(self, root: Path, *, max_upload_bytes=50 * 1024 * 1024, max_pages=200):
        self.root = root.absolute()
        self.lock = RLock()
        self.phase_listeners = {}
        self.max_upload_bytes, self.max_pages = max_upload_bytes, max_pages
        safe_path(self.root).mkdir(parents=True, exist_ok=True)
        safe_path(self.root, "documents").mkdir(exist_ok=True)

    public_store = None
    personal = None

    def root_for(self, identifier):
        if self.public_store and identifier in self.public_store.public_ids:
            return self.public_store.root
        return self.root

    def scope(self, identifier):
        if not self.personal or not identifier or identifier in self.public_store.public_ids:
            return "public"
        return "personal"

    def visible(self, library="all"):
        if self.public_store and library != "personal":
            yield from self.public_store.public_ids
        for key in self.identifiers():
            if library in ("all", self.scope(key)):
                yield key

    def directory(self, identifier):
        try:
            parsed = UUID(str(identifier))
            if parsed.version != 4 or str(parsed) != str(identifier):
                raise ValueError
        except ValueError:
            fail(404, "document_not_found", "Không tìm thấy tài liệu.")
        return safe_path(self.root_for(str(parsed)), "documents", str(parsed))

    def load(self, identifier):
        with self.lock:
            directory = self.directory(identifier)
            path = safe_path(
                self.root_for(directory.name), "documents", directory.name, "document.json"
            )
            if not path.is_file():
                fail(404, "document_not_found", "Không tìm thấy tài liệu.")
            doc = json.loads(path.read_text(encoding="utf-8"))
            metadata = doc["metadata"]
            metadata.setdefault("accepted", metadata["confirmed"])
            metadata.setdefault(
                "acceptance_origin", "user" if metadata["confirmed"] or metadata["edits"] else None
            )
            metadata.setdefault("acceptance_history", [])
            return doc

    def save(self, document):
        with self.lock:
            if self.public_store and document["id"] in self.public_store.public_ids:
                fail(403, "public_document", "Báo cáo mẫu chỉ cho phép đọc.")
            document["updated_at"] = now()
            path = safe_path(self.root, "documents", document["id"], "document.json")
            # Windows can deny replace while an external reader briefly holds the file.
            for delay in (0.025, 0.075, 0.2, None):
                try:
                    atomic_json(path, document)
                    break
                except PermissionError:
                    if delay is None:
                        raise
                    time.sleep(delay)

    def identifiers(self):
        for path in safe_path(self.root, "documents").iterdir():
            try:
                if (
                    UUID(path.name).version == 4
                    and path.is_dir()
                    and (path / "document.json").is_file()
                ):
                    yield path.name
            except ValueError:
                continue

    def public(self, document):
        public = {key: value for key, value in document.items() if not key.startswith("_")}
        public["scope"] = self.scope(document["id"])
        if document.get("qa_ready") and document.get("job"):
            counts = document.get("_index", {}).get("counts", {})
            public["job"] = dict(
                document["job"],
                counts={k: counts[k] for k in ("nodes", "edges", "facts", "chunks") if k in counts},
            )
        return public

    def file(self, identifier):
        doc = self.load(identifier)
        path = safe_path(self.root_for(identifier), "documents", identifier, "original.pdf")
        if self.personal and self.scope(identifier) == "personal" and not path.is_file():
            self.personal.restore_pdf(doc, path)
        return path

    def ingest_or_reuse(self, temporary, filename):
        with self.lock, temporary.open("rb") as stream:
            if self.personal:
                rights = self.personal.data.access()
                if not rights["ocr_enabled"]:
                    fail(403, "permission", "Bạn cần quyền tải lên và OCR.")
                if temporary.stat().st_size > rights["pdf_mb"] * 1024 * 1024:
                    fail(413, "pdf_limit", "Tệp vượt hạn mức dung lượng PDF của tài khoản.")
            content_id = "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest()
            matches = (self.load(key) for key in self.identifiers())
            doc = max(
                (d for d in matches if d["content_id"] == content_id),
                key=lambda d: (bool(d.get("latest_result")), d["updated_at"]),
                default=None,
            )
            if doc:
                return doc, False
            if self.personal and len(list(self.identifiers())) >= rights["document_limit"]:
                fail(
                    429,
                    "document_limit",
                    "Đã đủ số tài liệu cá nhân. Hãy xóa bớt trước khi tải lên.",
                )
            doc = self.ingest(temporary, filename)
            if self.personal:
                self.personal.upload(doc)
            return doc, True

    def ingest(self, temporary, filename):
        """The temporary file has already passed streaming byte limits."""
        with temporary.open("rb") as stream:
            if stream.read(5) != b"%PDF-":
                fail(415, "not_pdf", "Chỉ chấp nhận tệp PDF có header hợp lệ.")
        try:
            with PDF_LOCK, pdfium.PdfDocument(temporary) as pdf:
                count = len(pdf)
                if count < 1:
                    raise ValueError
                # Reject encrypted PDFs even if an empty password happens to open.
                if pdfium.raw.FPDF_GetSecurityHandlerRevision(pdf.raw) != -1:
                    raise ValueError
        except Exception:
            fail(422, "invalid_pdf", "PDF hỏng hoặc có mã hóa/mật khẩu.")
        if count > self.max_pages:
            fail(413, "page_limit", "PDF vượt giới hạn số trang.")
        with temporary.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        identifier = str(uuid4())
        directory = self.directory(identifier)
        directory.mkdir(exist_ok=False)
        target = safe_path(self.root, "documents", identifier, "original.pdf")
        # New UUID directory only; never use client filename as a path.
        with temporary.open("rb") as source, target.open("xb") as output:
            while chunk := source.read(1024 * 1024):
                output.write(chunk)
            output.flush()
            os.fsync(output.fileno())
        filename = filename.replace("\\", "/").split("/")[-1]
        filename = "".join(c for c in filename if c.isprintable())[:240] or "document.pdf"
        document = dict(
            id=identifier,
            filename=filename,
            size_bytes=target.stat().st_size,
            content_id=f"sha256:{digest}",
            page_count=count,
            created_at=now(),
            updated_at=now(),
            state="uploaded",
            stage="uploaded",
            qa_ready=False,
            metadata_revision=0,
            runtime_identity=dict(symbol=f"document:{identifier}", year=None),
            metadata=dict(
                suggestions=empty_suggestions(),
                values={key: None for key in MetadataValues.model_fields},
                confirmed=False,
                accepted=False,
                acceptance_origin=None,
                acceptance_history=[],
                edits=[],
                preflight=None,
            ),
            job=None,
            latest_result=None,
            limits=dict(max_upload_bytes=self.max_upload_bytes, max_pages=self.max_pages),
            _processing_attempt=str(uuid4()),
            _original_pdf=f"documents/{identifier}/original.pdf",
            _attempts={},
        )
        self.save(document)
        return document

    def patch(self, identifier, revision, confirmed, values):
        with self.lock:
            doc = self.load(identifier)
            if revision != doc["metadata_revision"]:
                fail(409, "metadata_revision_conflict", "Thông tin đã thay đổi. Hãy tải lại.")
            if doc["job"] and doc["job"]["state"] in ("queued", "processing"):
                fail(409, "job_active", "Đợi nhận diện metadata hoàn tất trước khi sửa.")
            if not (doc.get("job") or {}).get("cache_only") and any(
                p.get("sending") or p["state"] == "uncertain" for p in doc.get("pages", [])
            ):
                fail(
                    409, "unknown_cost", "Cần đối chiếu trang bị gián đoạn trước khi sửa tài liệu."
                )
            if values.stock_ticker:
                values.stock_ticker = values.stock_ticker.strip().upper()
            if confirmed and (
                (values.stock_ticker and not re.fullmatch("[A-Z0-9]{2,10}", values.stock_ticker))
                or not 2000 <= (values.reporting_year or 0) <= 2099
                or not values.company_name
                or not values.company_name.strip()
                or values.reporting_year is None
            ):
                fail(
                    422,
                    "metadata_required",
                    "Kiểm tra tên công ty, mã chứng khoán (nếu có) và năm báo cáo (2000–2099).",
                )
            metadata = doc["metadata"]
            updated = values.model_dump(mode="json")
            for field, value in updated.items():
                if value != metadata["values"][field]:
                    metadata["edits"].append(
                        dict(
                            field=field,
                            previous=metadata["values"][field],
                            value=value,
                            origin="user",
                            metadata_revision=revision + 1,
                            updated_at=now(),
                        )
                    )
            metadata.update(
                values=updated, confirmed=confirmed, accepted=confirmed, acceptance_origin="user"
            )
            doc["metadata_revision"] += 1
            doc["state"] = "ready" if confirmed else "needs_metadata"
            doc.update(stage="uploaded" if confirmed else "needs_confirmation", qa_ready=False)
            doc["runtime_identity"]["year"] = str(values.reporting_year) if confirmed else None
            doc["latest_result"] = None
            doc.pop("coverage", None)
            self.save(doc)
            return doc

    def auto_accept(self, doc):
        """Worker holds writer lock; never replace user-entered values."""
        metadata = doc["metadata"]
        if (
            metadata["confirmed"]
            or metadata["edits"]
            or metadata.get("acceptance_origin") == "user"
            or not core_metadata_resolved(metadata["suggestions"], doc["content_id"])
        ):
            return False
        values = {
            key: field["candidates"][0]["value"] if field["status"] == "resolved" else None
            for key, field in metadata["suggestions"].items()
        }
        validated = MetadataValues.model_validate(values).model_dump(mode="json")
        previous = metadata["values"]
        doc["metadata_revision"] += 1
        metadata.update(values=validated, accepted=True, confirmed=False, acceptance_origin="auto")
        metadata["acceptance_history"].append(
            dict(
                origin="auto",
                previous=previous,
                values=validated,
                metadata_revision=doc["metadata_revision"],
                attempt_id=doc["job"]["id"],
                updated_at=now(),
            )
        )
        doc["runtime_identity"]["year"] = str(validated["reporting_year"])
        doc["latest_result"] = None
        return True
