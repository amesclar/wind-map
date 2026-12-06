"""The feedback endpoint: validate, cap, then file one tracker issue (optionally with files).

Two routes, both under `/api/feedback`:

- `GET`  answers `{"enabled": bool, "missing": [...]}` so a UI can hide the control when the deployment
  has no tracker credentials. It never says whether the credentials work, only whether they are set.
- `POST` accepts JSON or multipart and answers `201 {"issue_key", "issue_url"}`. Failures answer with a
  code object (`{"code": "..."}`), never with the submitted text.
"""

# ruff: noqa: UP045 — `X | None` needs Python 3.10 at runtime, and this tool keeps the 3.9 floor.

from __future__ import annotations

import json
import logging
import re

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError, field_validator
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from feedback.api import attachments as attachment_rules
from feedback.api import config, jira
from feedback.api.limiter import FeedbackLimiter
from feedback.api.net import client_ip

logger = logging.getLogger(__name__)

MAX_SUBJECT = 50
MAX_COMMENTS = 1000
MAX_EMAIL = 254
MAX_USER_AGENT = 200
MAX_VIEWPORT = 900
MAX_EXTRA_FIELDS = 10
MAX_EXTRA_VALUE = 200
MAX_FORM_FIELDS = 20
MAX_FORM_PART_BYTES = 1024 * 1024
MULTIPART = "multipart/form-data"
FEEDBACK_FIELDS = (
    "type",
    "subject",
    "comments",
    "contact_email",
    "app_version",
    "timezone",
    "user_agent",
    "viewport",
)
EXTRA_KEY = re.compile(r"[a-z][a-z0-9_]{0,31}")

_TAGS = re.compile(r"<[^>]*>")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_EMAIL = re.compile(r"[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+")


def clean_text(value, single_line=False):
    # type: (object, bool) -> object
    """Plain text only: HTML tags and control characters removed, then trimmed."""
    if not isinstance(value, str):
        return value
    text = _CONTROL.sub("", _TAGS.sub("", value.replace("\r\n", "\n").replace("\r", "\n")))
    if single_line:
        text = " ".join(text.split())
    return text.strip()


def parse_extra(raw):
    # type: (object) -> dict[str, str]
    """The app's own fields: a JSON object of scalars, capped and keyed the app's way.

    This is the extension point: an app that knows something the generic form does not (which map
    zoom, which record) sends it here and it becomes one more line on the issue. Anything that is
    not an object of at most ten short scalar values is refused rather than silently dropped.
    """
    if raw in (None, "", b""):
        return {}
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "replace")
    try:
        parsed = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError as exc:
        raise ValueError("extra must be a JSON object") from exc
    if not isinstance(parsed, dict):
        raise ValueError("extra must be a JSON object")
    if len(parsed) > MAX_EXTRA_FIELDS:
        raise ValueError(f"extra has more than {MAX_EXTRA_FIELDS} fields")
    cleaned = {}
    for key, value in parsed.items():
        if not isinstance(key, str) or not EXTRA_KEY.fullmatch(key):
            raise ValueError("extra keys are lower-case words of at most 32 characters")
        if isinstance(value, (int, float, bool)):
            value = str(value)
        if not isinstance(value, str):
            raise ValueError("extra values are text, numbers or booleans")
        cleaned[key] = clean_text(value, single_line=True)[:MAX_EXTRA_VALUE]
    return cleaned


class FeedbackRequest(BaseModel):
    type: str = Field(..., min_length=1, max_length=32)
    subject: str = Field(..., min_length=1, max_length=MAX_SUBJECT)
    comments: str = Field(..., min_length=1, max_length=MAX_COMMENTS)
    contact_email: str | None = Field(None, max_length=MAX_EMAIL)
    # Informational breadcrumbs from the browser; never used for routing or access.
    app_version: str = Field("", max_length=50)
    timezone: str = Field("", max_length=64)
    user_agent: str = Field("", max_length=1000)
    viewport: str = Field("", max_length=MAX_VIEWPORT)
    extra: dict = Field(default_factory=dict)

    @field_validator("subject", mode="before")
    @classmethod
    def _subject(cls, value):
        return clean_text(value, single_line=True)

    @field_validator("comments", mode="before")
    @classmethod
    def _comments(cls, value):
        return clean_text(value)

    @field_validator("contact_email", mode="before")
    @classmethod
    def _email(cls, value):
        cleaned = clean_text(value, single_line=True)
        return cleaned or None

    @field_validator("contact_email")
    @classmethod
    def _email_format(cls, value):
        if value is not None and not _EMAIL.fullmatch(value):
            raise ValueError("not a valid email address")
        return value

    @field_validator("app_version", "timezone", "user_agent", "viewport", mode="before")
    @classmethod
    def _breadcrumb(cls, value):
        return clean_text(value, single_line=True)

    @field_validator("extra", mode="before")
    @classmethod
    def _extra(cls, value):
        return parse_extra(value)


class FeedbackResponse(BaseModel):
    issue_key: str
    issue_url: str
    # Only present when the issue was filed but its files could not be attached.
    attachments_failed: bool | None = None


def _invalid(exc):
    # type: (ValidationError) -> JSONResponse
    """Field names and messages only: the submitted text is never echoed or logged."""
    errors = [{"loc": list(item["loc"]), "msg": item["msg"], "type": item["type"]} for item in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


async def _read_body(request, settings):
    # type: (Request, object) -> bytes
    """The JSON request body, rejected with 413 as soon as it passes the size cap."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > settings.max_body_bytes:
        raise HTTPException(413, detail="Request body too large")
    chunks = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > settings.max_body_bytes:
            raise HTTPException(413, detail="Request body too large")
        chunks.append(chunk)
    return b"".join(chunks)


async def _capped_stream(request, settings):
    # type: (Request, object) -> object
    """The request body, refused with 413 as soon as it passes the multipart cap.

    The `Content-Length` check catches an honest client; this counter is the backstop for a chunked
    body, which declares no length at all.
    """
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > settings.max_request_bytes:
            raise HTTPException(413, detail={"code": "feedback_request_too_large"})
        yield chunk


def _form_payload(form):
    # type: (FormData) -> dict
    return {name: form.get(name) for name in FEEDBACK_FIELDS if form.get(name) is not None}


async def _parse_multipart(request, settings):
    # type: (Request, object) -> tuple
    """Parse and validate the multipart body, closing every spooled file on the way out."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > settings.max_request_bytes:
        raise HTTPException(413, detail={"code": "feedback_request_too_large"})
    try:
        form = await MultiPartParser(
            request.headers,
            _capped_stream(request, settings),
            max_files=settings.max_files + 1,
            max_fields=MAX_FORM_FIELDS,
            max_part_size=MAX_FORM_PART_BYTES,
        ).parse()
    except MultiPartException as exc:
        raise HTTPException(422, detail={"code": "feedback_invalid_multipart"}) from exc
    try:
        uploads = form.getlist("files")
        if any(not isinstance(upload, UploadFile) for upload in uploads):
            raise HTTPException(422, detail={"code": "feedback_invalid_multipart"})
        if len(uploads) > settings.max_files:
            raise HTTPException(422, detail={"code": "feedback_too_many_files"})
        data = FeedbackRequest.model_validate(_form_payload(form))
        files = []
        remaining = settings.max_files_bytes
        try:
            for upload in uploads:
                attachment = await attachment_rules.load_attachment(upload, remaining, settings)
                remaining -= len(attachment.content)
                files.append(attachment)
        except attachment_rules.AttachmentError as exc:
            raise HTTPException(exc.status_code, detail={"code": exc.code, "message": exc.message}) from exc
        return data, files
    finally:
        for _, value in form.multi_items():
            if isinstance(value, UploadFile):
                await value.close()


async def _note_missing_attachments(issue_key, description, files, settings):
    # type: (str, str, list, object) -> None
    """Say on the issue which files were lost, so a retry does not file a duplicate."""
    names = ", ".join(item.name for item in files)
    count = len(files)
    plural = "" if count == 1 else "s"
    note = f"Attachments: {count} file{plural} were sent with this feedback but could not be uploaded ({names})."
    try:
        await jira.append_description_note(issue_key, description, note, settings)
    except jira.JiraError as exc:
        logger.warning("Feedback attachment note could not be added: %s", type(exc).__name__)


def build_router(settings_loader=None):
    # type: (object) -> APIRouter
    """The router to mount. Settings are read per request, so a deployment without them answers 503."""
    load = settings_loader or config.load
    router = APIRouter(prefix="/api/feedback", tags=["feedback"])
    # One limiter per router: the caps are per process, and a second mount is a second process's worth.
    limiters = {}

    def limiter_for(settings):
        key = (settings.max_per_hour, settings.global_max_per_hour)
        if key not in limiters:
            limiters[key] = FeedbackLimiter(settings.max_per_hour, settings.global_max_per_hour)
        return limiters[key]

    @router.get("")
    async def capability():
        """Whether this deployment can file feedback, and which variables are missing if not."""
        settings = load()
        return {"enabled": settings.enabled, "missing": settings.missing()}

    @router.post("", response_model=FeedbackResponse, response_model_exclude_none=True, status_code=201)
    async def submit_feedback(request: Request):
        settings = load()
        if not settings.enabled:
            raise HTTPException(503, detail={"code": "feedback_unavailable"})
        kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
        files = []
        try:
            if kind == MULTIPART:
                data, files = await _parse_multipart(request, settings)
            elif kind in ("", "application/json"):
                data = FeedbackRequest.model_validate_json(await _read_body(request, settings))
            else:
                raise HTTPException(415, detail={"code": "feedback_unsupported_media_type"})
        except ValidationError as exc:
            return _invalid(exc)
        retry_after = limiter_for(settings).try_acquire(client_ip(request, settings))
        if retry_after is not None:
            raise HTTPException(
                429,
                detail={"code": "feedback_rate_limited"},
                headers={"Retry-After": str(retry_after)},
            )
        description = jira.build_description(
            data.comments,
            data.type,
            data.contact_email,
            {
                "App version": data.app_version,
                "Timezone": data.timezone,
                "User agent": data.user_agent[:MAX_USER_AGENT],
                "Viewport": data.viewport[:MAX_VIEWPORT],
            },
            data.extra,
        )
        try:
            issue = await jira.create_feedback_issue(data.subject, description, data.type, settings)
        except jira.JiraError as exc:
            raise HTTPException(502, detail={"code": "feedback_failed"}) from exc
        if not files:
            return issue
        try:
            await jira.attach_files(issue["issue_key"], files, settings)
        except jira.JiraError:
            # The issue exists, so an error would invite a retry that files a duplicate.
            await _note_missing_attachments(issue["issue_key"], description, files, settings)
            return {**issue, "attachments_failed": True}
        return issue

    return router
