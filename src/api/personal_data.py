"""Server-only Supabase data access, bound to one verified account per instance."""

import os
import re
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID, uuid4

import httpx
from fastapi import HTTPException

_KEYS = {
    "profiles": "owner_id",
    "conversations": "id",
    "messages": "id",
    "documents": "id",
    "feedback": "message_id",
    "usage": "request_id",
}
_BUCKET = "/storage/v1/object/fintrace-documents"


class PersonalData:
    """The server derives owner from Auth. Callers never supply an arbitrary owner filter."""

    def __init__(self, owner: str):
        self.owner = str(UUID(owner))
        url = os.getenv("SUPABASE_URL", "").rstrip("/")
        key = os.getenv("FINTRACE_SUPABASE_SECRET_KEY")
        if not key or not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url):
            raise HTTPException(503, "Chưa cấu hình kho dữ liệu cá nhân.")
        headers = {"apikey": key}
        if not key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {key}"
        self.client = httpx.Client(base_url=url, headers=headers, timeout=30)

    def close(self):
        self.client.close()

    def _request(self, method, path, *, binary=False, **kwargs):
        try:
            response = self.client.request(method, path, **kwargs)
            if response.is_success:
                if binary:
                    return response.content
                return response.json() if response.content else None
            if response.status_code == 409:
                raise HTTPException(409, "Dữ liệu liên kết không còn hợp lệ.")
        except (httpx.HTTPError, ValueError):
            pass
        raise HTTPException(503, "Không thể đồng bộ dữ liệu cá nhân. Vui lòng thử lại.")

    def _filters(self, filters):
        if any(
            k
            not in {
                "id",
                "message_id",
                "conversation_id",
                "request_id",
                "status",
                "kind",
                "owner_id",
            }
            for k in filters
        ):
            raise ValueError("Invalid filter")
        return {k: f"eq.{v}" for k, v in {**filters, "owner_id": self.owner}.items()}

    def rows(self, table: str, *, select="*", **filters):
        key = _KEYS[table]
        if select != "*" and not re.fullmatch(r"[a-z_]+(,[a-z_]+)*", select):
            raise ValueError("Invalid projection")
        params = {**self._filters(filters), "select": select, "order": key, "limit": 200}
        rows = []
        while True:
            params["offset"] = len(rows)
            page = self._request("GET", f"/rest/v1/{table}", params=params)
            rows.extend(page)
            if len(page) < params["limit"]:
                return rows

    def save(self, table: str, row: dict):
        key = _KEYS[table]
        if table == "usage" or (key != "owner_id" and not row.get(key)):
            raise ValueError("Invalid upsert")
        payload = {**row, "owner_id": self.owner, "updated_at": datetime.now(UTC).isoformat()}
        return self._request(
            "POST",
            f"/rest/v1/{table}",
            headers={"Prefer": "resolution=merge-duplicates,return=representation"},
            json=payload,
        )[0]

    def delete(self, table: str, **filters):
        if table in ("profiles", "usage") or table not in _KEYS or not filters.get(_KEYS[table]):
            raise ValueError("Deletion requires an explicit target")
        self._request("DELETE", f"/rest/v1/{table}", params=self._filters(filters))

    def _object(self, path):
        # Keep the same relative layout in the private bucket and the document cache.
        doc_id, sep, suffix = path.partition("/")
        if (
            not sep
            or doc_id != str(UUID(doc_id))
            or not re.fullmatch(
                r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*", suffix
            )
        ):
            raise ValueError("Invalid document object path")
        return f"{self.owner}/{path}"

    def upload(self, path: str, data: bytes, content_type="application/octet-stream"):
        self._request(
            "POST",
            f"{_BUCKET}/{self._object(path)}",
            headers={"Content-Type": content_type, "x-upsert": "true"},
            content=data,
        )

    def download(self, path: str) -> bytes:
        # A stable URL may be served from the Storage CDN after replacement or deletion.
        return self._request(
            "GET",
            f"{_BUCKET}/{self._object(path)}",
            params={"cacheNonce": uuid4().hex},
            binary=True,
        )

    def remove(self, paths: list[str]):
        if paths:
            self._request("DELETE", _BUCKET, json={"prefixes": [self._object(p) for p in paths]})

    def _rpc(self, name, **kwargs):
        return self._request(
            "POST",
            f"/rest/v1/rpc/fintrace_{name}",
            json={"p_owner": self.owner, **kwargs},
        )

    def usage(self) -> dict:
        return self._rpc("usage")

    def reserve(
        self,
        request_id: str,
        kind: str,
        units: int,
        amount: Decimal,
        *,
        qa_limit=5,
        ocr_limit=50,
        budget=Decimal("5"),
    ) -> bool:
        result = self._rpc(
            "reserve",
            p_request=request_id,
            p_kind=kind,
            p_units=units,
            p_amount=str(amount),
            p_qa_limit=qa_limit,
            p_ocr_limit=ocr_limit,
            p_budget=str(budget),
        )
        if result in ("ok", "duplicate"):
            return result == "ok"
        detail = {
            "busy": "Tài khoản đang xử lý một tác vụ cùng loại.",
            "budget": "Đã chạm giới hạn chi phí của bản demo.",
            "quota": "Đã hết lượt hỏi hôm nay."
            if kind == "qa"
            else "Không đủ hạn mức OCR tháng này.",
        }
        raise HTTPException(429, detail.get(result, "Chưa thể giữ chỗ cho tác vụ."))

    def settle(
        self, request_id, amount: Decimal | None, *, status="completed", tokens=0, units=None
    ):
        """Unknown provider outcomes keep the unused part reserved until reconciled."""
        return self._rpc(
            "settle",
            p_request=request_id,
            p_cost=str(amount or 0),
            p_tokens=tokens,
            p_units=units,
            p_status="unknown" if amount is None else status,
        )

    def recover(self):
        """Only after acquiring the exclusive workspace writer lock on a fresh worker."""
        self._request(
            "PATCH",
            "/rest/v1/usage",
            params=self._filters({"status": "reserved"}),
            json={"status": "unknown", "updated_at": datetime.now(UTC).isoformat()},
        )
