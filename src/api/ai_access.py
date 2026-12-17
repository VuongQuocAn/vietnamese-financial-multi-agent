"""Cloud-only commands. The verified actor is always bound by cloud_auth."""

import hashlib
import os
import secrets
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AccessRequest(Command):
    message: str = Field(default="", max_length=400)


class Redeem(Command):
    code: str = Field(min_length=24, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class Account(Command):
    owner_id: UUID


class Reject(Command):
    request_id: UUID


class CancelInvite(Command):
    id: UUID


class HandleFeedback(Account):
    message_id: UUID
    handled: StrictBool


class Limits(Command):
    qa: StrictBool
    ocr: StrictBool
    qa_limit: int = Field(strict=True, ge=0, le=100)
    ocr_limit: int = Field(strict=True, ge=0, le=1000)
    document_limit: int = Field(strict=True, ge=0, le=50)
    pdf_mb: int = Field(strict=True, ge=1, le=20)


class Grant(Limits, Account):
    days: Literal[0, 1, 7, 30]
    request_id: UUID | None = None


class Invite(Limits):
    days: Literal[0, 1, 7, 30]
    validity_days: Literal[1, 7, 30]


USD = Annotated[Decimal, Field(ge=0, le=1000, decimal_places=4, allow_inf_nan=False)]


class Settings(Limits):
    owner_qa_limit: int = Field(strict=True, ge=0, le=100)
    owner_ocr_limit: int = Field(strict=True, ge=0, le=1000)
    owner_document_limit: int = Field(strict=True, ge=0, le=50)
    owner_pdf_mb: int = Field(strict=True, ge=1, le=20)
    version: int = Field(strict=True, ge=1)
    enabled: StrictBool
    public_paused: StrictBool
    public_daily: USD
    public_monthly: USD
    owner_daily: USD
    owner_monthly: USD
    total_daily: USD
    total_monthly: USD


_ADMIN = {
    "settings": Settings,
    "stop": Command,
    "grant": Grant,
    "suspend": Account,
    "revoke": Account,
    "reject": Reject,
    "invite": Invite,
    "cancel-invite": CancelInvite,
    "feedback": HandleFeedback,
}
_MEMBER = {"request": AccessRequest, "redeem": Redeem}


def manage(data, action, body, *, admin):
    model = (_ADMIN if admin else _MEMBER).get(action)
    if not model:
        raise HTTPException(404, "Thao tác không hợp lệ.")
    if admin and not data.access()["admin"]:
        raise HTTPException(403, "Chỉ Owner được quản trị.")
    try:
        command = model.model_validate(body)
    except ValidationError:
        # Never echo a submitted code or a raw validation message.
        raise HTTPException(422, "Vui lòng kiểm tra lại thông tin đã nhập.") from None
    if isinstance(command, (Invite, Grant)) and not (command.qa or command.ocr):
        raise HTTPException(422, "Hãy chọn quyền hỏi đáp hoặc OCR.")
    payload = command.model_dump(mode="json", exclude_none=True)
    if isinstance(command, Settings):
        # Numeric JSON for the dashboard. All arithmetic is PostgreSQL numeric.
        for key, value in command.model_dump().items():
            if isinstance(value, Decimal):
                payload[key] = float(value)
    result = {"ok": True}
    if action in ("invite", "redeem"):
        if action == "invite":
            result["code"] = code = secrets.token_urlsafe(24)
        else:
            code = payload.pop("code")
        payload["digest"] = hashlib.sha256(code.encode()).hexdigest()
    status = data.manage(action, payload)
    if status != "ok":
        errors = {
            "invalid": (400, "Mã không hợp lệ, đã dùng hoặc hết hạn."),
            "denied": (403, "Tài khoản chưa thể thực hiện thao tác này."),
            "duplicate": (429, "Đã gửi yêu cầu. Vui lòng chờ duyệt hoặc thử lại sau 5 phút."),
            "stale": (409, "Cấu hình đã thay đổi. Hãy tải lại trước khi lưu."),
        }
        raise HTTPException(*errors.get(status, (409, "Dữ liệu đã thay đổi. Hãy tải lại.")))
    return result


def _readiness(report, data, model):
    """Estimate current headroom for the UI. Only the transaction can approve a send."""
    from ..core.luna import MODEL, Luna

    settings, totals = report["settings"], report["totals"]
    owner = next(user for user in report["users"] if user["access"]["admin"])
    limits = {k: Decimal(str(v)) for k, v in settings.items() if k.endswith(("_daily", "_monthly"))}
    spent = {k: Decimal(str(v)) for k, v in totals.items() if k.endswith("_usd")}
    available = max(
        0,
        min(
            limits["total_daily"] - spent["today_usd"],
            min(limits["total_monthly"], data.budget) - spent["month_usd"],
        )
        - spent["reserved_usd"],
    )
    totals["available_usd"] = available
    for pool in ("public_", "owner_"):
        remaining = (
            min(
                limits[pool + "daily"] - spent[pool + "day_usd"],
                limits[pool + "monthly"] - spent[pool + "month_usd"],
            )
            - spent[pool + "reserved_usd"]
        )
        totals[pool + "available_usd"] = max(0, min(available, remaining))

    def ready(kind, reservation):
        return (
            data.enabled
            and owner["access"][kind + "_enabled"]
            and owner[kind + "_used"] < owner["access"][kind + "_limit"]
            and 0 < reservation <= totals["owner_available_usd"]
        )

    return dict(
        report,
        deployment_enabled=data.deployment_enabled,
        deployment_monthly=data.budget,
        jobs_enabled=data.jobs_enabled,
        key_ready=data.key_ready,
        qa_model=model,
        qa_models=["gpt-4o-mini", MODEL],
        ocr_model=MODEL,
        qa_ready=ready("qa", Decimal(os.getenv("FINTRACE_QA_USD", "0.05"))),
        ocr_ready=ready("ocr", Luna.MAX_COST),
    )


def access_routes(app, guest):
    from .personal_data import PersonalData

    @app.get("/api/access")
    def access(request: Request):
        with PersonalData(request.scope["fintrace_owner"]) as data:
            return {"admin": data.access()["admin"]}

    @app.get("/api/admin")
    def dashboard(request: Request):
        with PersonalData(request.scope["fintrace_owner"]) as data:
            report = data.dashboard()
            if not report:
                raise HTTPException(403, "Chỉ Owner được quản trị.")
            return _readiness(report, data, guest.state.demo.settings.model)

    @app.post("/api/{section}/{action}")
    async def submit(section: Literal["access", "admin"], action: str, request: Request):
        from asyncio import to_thread

        try:
            body = await request.json()
        except ValueError:
            raise HTTPException(400, "Thông tin không hợp lệ.") from None
        with PersonalData(request.scope["fintrace_owner"]) as data:
            return await to_thread(manage, data, action, body, admin=section == "admin")
