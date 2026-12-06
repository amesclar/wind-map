"""Every value this tool needs, from the environment, with nothing site-specific compiled in."""

from __future__ import annotations

import os
from dataclasses import dataclass


class ConfigError(RuntimeError):
    """A required variable is missing or malformed; the message names it."""


def _text(name, default=""):
    # type: (str, str) -> str
    return (os.getenv(name, default) or "").strip()


def _number(name, default, minimum=0):
    # type: (str, int, int) -> int
    raw = _text(name, str(default))
    try:
        value = int(raw)
    except ValueError as exc:
        raise ConfigError(f"{name} must be a whole number, not {raw!r}") from exc
    if value < minimum:
        raise ConfigError(f"{name} must be at least {minimum}, not {value}")
    return value


def _labels(name):
    # type: (str) -> tuple[str, ...]
    return tuple(part.strip() for part in _text(name).split(",") if part.strip())


@dataclass(frozen=True)
class Settings:
    """The tool's configuration. Built from the environment on every request, so a test can set it."""

    base_url: str
    email: str
    token: str
    project: str
    labels: tuple[str, ...]
    issue_types: dict[str, str]
    fallback_issue_type: str
    max_per_hour: int
    global_max_per_hour: int
    max_files: int
    max_file_bytes: int
    max_files_bytes: int
    max_request_bytes: int
    max_body_bytes: int
    timeout_seconds: float
    trusted_proxy_hops: int
    trusted_proxy_ips: tuple[str, ...]

    @property
    def api_root(self) -> str:
        """`JIRA_BASE_URL` without a trailing slash, so the paths join cleanly."""
        return self.base_url.rstrip("/")

    def missing(self) -> list[str]:
        """The required variables that are unset, in the order a person would set them."""
        required = (("JIRA_BASE_URL", self.base_url), ("JIRA_EMAIL", self.email))
        absent = [name for name, value in required if not value]
        if not self.token:
            absent.append("JIRA_API_TOKEN")
        if not self.project:
            absent.append("JIRA_FEEDBACK_PROJECT")
        return absent

    @property
    def enabled(self) -> bool:
        """True only when every required variable is set, so a copy without them hides the control."""
        return not self.missing()


def _issue_types(raw: str):
    # type: (str) -> dict[str, str]
    types = {}
    for pair in raw.split(","):
        name, _, issue_type = pair.partition(":")
        if name.strip() and issue_type.strip():
            types[name.strip()] = issue_type.strip()
    if not types:
        raise ConfigError("FEEDBACK_ISSUE_TYPES must map at least one feedback type to an issue type")
    return types


def load() -> Settings:
    """Read the settings, raising ConfigError when a number is malformed."""
    return Settings(
        base_url=_text("JIRA_BASE_URL"),
        email=_text("JIRA_EMAIL"),
        token=_text("JIRA_API_TOKEN"),
        project=_text("JIRA_FEEDBACK_PROJECT"),
        labels=_labels("FEEDBACK_LABELS"),
        issue_types=_issue_types(_text("FEEDBACK_ISSUE_TYPES", "bug:Bug,new feature:Task,comment:Task")),
        fallback_issue_type=_text("FEEDBACK_FALLBACK_ISSUE_TYPE", "Task"),
        max_per_hour=_number("FEEDBACK_MAX_PER_HOUR", 5, 1),
        global_max_per_hour=_number("FEEDBACK_GLOBAL_MAX_PER_HOUR", 50, 1),
        max_files=_number("FEEDBACK_MAX_FILES", 3, 1),
        max_file_bytes=_number("FEEDBACK_MAX_FILE_BYTES", 4 * 1024 * 1024, 1024),
        max_files_bytes=_number("FEEDBACK_MAX_FILES_BYTES", 12 * 1024 * 1024, 1024),
        max_request_bytes=_number("FEEDBACK_MAX_REQUEST_BYTES", 13 * 1024 * 1024, 1024),
        max_body_bytes=_number("FEEDBACK_MAX_BODY_BYTES", 64 * 1024, 1024),
        timeout_seconds=float(_number("JIRA_TIMEOUT_SECONDS", 15, 1)),
        trusted_proxy_hops=_number("TRUSTED_PROXY_HOPS", 0, 0),
        trusted_proxy_ips=_labels("TRUSTED_PROXY_IPS"),
    )
