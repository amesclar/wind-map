"""File, attach to and annotate a tracker issue over Jira's REST v2 API.

Every value that differs between sites comes from `config`: the project key, the label set, the
issue-type mapping, the base URL and the credentials. REST v2 keeps the description as plain text,
which is what a feedback body is.
"""

from __future__ import annotations

import logging
import re

import httpx

from feedback.api import config

logger = logging.getLogger(__name__)

TIMEOUT = httpx.Timeout(15.0)


class JiraError(Exception):
    """The tracker timed out, was unreachable or rejected the issue. Carries no response body."""


def build_description(comments, feedback_type, contact_email=None, breadcrumbs=None, extra=None):
    # type: (str, str, str | None, dict | None, dict | None) -> str
    """The user's words, the reported type, their contact, then the breadcrumbs a report carries.

    `extra` is the app's own extension point: an app passes the fields only it knows (a map zoom, a
    selected record id) and they land as further `Key: value` lines. The keys are the app's, so they
    are listed after the standard ones and never replace them.
    """
    parts = [comments, f"Type: {feedback_type}"]
    if contact_email:
        parts.append(f"Contact: {contact_email}")
    lines = [f"{key}: {value if value not in (None, '') else 'unknown'}" for key, value in (breadcrumbs or {}).items()]
    for key, value in (extra or {}).items():
        lines.append(f"{key}: {value}")
    if lines:
        parts.append("\n".join(lines))
    return "\n\n".join(parts)


# A name, not a literal tuple: the 3.14 formatter drops the parentheses from `except (A, B)`, and the
# result is syntax a 3.9 consumer cannot run (repo-tools' own `ruff` job checks exactly that).
_UNREADABLE = (ValueError, AttributeError)


def _issue_type_rejected(response):
    # type: (httpx.Response) -> bool
    try:
        errors = response.json().get("errors", {})
    except _UNREADABLE:
        return False
    return isinstance(errors, dict) and "issuetype" in errors


def _payload(subject, description, issue_type, settings):
    # type: (str, str, str, object) -> dict
    fields = {}
    fields["project"] = {"key": settings.project}
    fields["summary"] = subject
    fields["description"] = description
    fields["issuetype"] = {"name": issue_type}
    if settings.labels:
        # Jira rejects an empty label list, and a copy without configured labels sends none.
        fields["labels"] = list(settings.labels)
    return {"fields": fields}


def _client(settings, timeout):
    # type: (object, float) -> httpx.AsyncClient
    return httpx.AsyncClient(
        auth=httpx.BasicAuth(settings.email, settings.token),
        timeout=timeout,
        headers={"Accept": "application/json"},
    )


async def _post(settings, subject, description, issue_type):
    # type: (object, str, str, str) -> httpx.Response
    async with _client(settings, settings.timeout_seconds) as client:
        return await client.post(
            f"{settings.api_root}/rest/api/2/issue",
            json=_payload(subject, description, issue_type, settings),
        )


async def create_feedback_issue(subject, description, feedback_type, settings=None):
    # type: (str, str, str, object) -> dict
    """File one issue and return `{issue_key, issue_url}`. Raises JiraError on any failure."""
    settings = settings or config.load()
    issue_type = settings.issue_types.get(feedback_type, settings.fallback_issue_type)
    try:
        response = await _post(settings, subject, description, issue_type)
        # The project may not offer a Bug type. The whole request was rejected, so retrying once as
        # the fallback cannot create a duplicate.
        rejected_type = issue_type != settings.fallback_issue_type and _issue_type_rejected(response)
        if response.status_code == 400 and rejected_type:
            response = await _post(settings, subject, description, settings.fallback_issue_type)
    except httpx.HTTPError as exc:
        logger.warning("Feedback request failed: %s", type(exc).__name__)
        raise JiraError("tracker request failed") from exc
    if response.status_code != 201:
        logger.warning("The tracker rejected the feedback issue with status %s", response.status_code)
        raise JiraError(f"tracker returned {response.status_code}")
    try:
        key = str(response.json()["key"])
    except (ValueError, KeyError, TypeError) as exc:
        raise JiraError("tracker response had no issue key") from exc
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*-\d+", key):
        raise JiraError("tracker returned an unexpected issue key")
    return {"issue_key": key, "issue_url": f"{settings.api_root}/browse/{key}"}


async def attach_files(issue_key, attachments, settings=None):
    # type: (str, list, object) -> None
    """Post every file to the issue in one multipart call. Raises JiraError on any failure."""
    settings = settings or config.load()
    files = [("file", (item.name, item.content, item.content_type)) for item in attachments]
    try:
        async with _client(settings, settings.timeout_seconds) as client:
            response = await client.post(
                f"{settings.api_root}/rest/api/2/issue/{issue_key}/attachments",
                files=files,
                headers={"X-Atlassian-Token": "no-check"},
            )
    except httpx.HTTPError as exc:
        logger.warning("Attachment request failed: %s", type(exc).__name__)
        raise JiraError("attachment request failed") from exc
    if response.status_code not in (200, 201):
        logger.warning("The tracker rejected the attachments with status %s", response.status_code)
        raise JiraError(f"tracker returned {response.status_code}")


async def append_description_note(issue_key, description, note, settings=None):
    # type: (str, str, str, object) -> None
    """Add `note` to the issue description. Raises JiraError on any failure."""
    settings = settings or config.load()
    payload = {"fields": {"description": f"{description}\n\n{note}"}}
    try:
        async with _client(settings, settings.timeout_seconds) as client:
            response = await client.put(
                f"{settings.api_root}/rest/api/2/issue/{issue_key}",
                json=payload,
            )
    except httpx.HTTPError as exc:
        logger.warning("Description update failed: %s", type(exc).__name__)
        raise JiraError("description update failed") from exc
    if response.status_code not in (200, 204):
        logger.warning("The tracker rejected the description update with status %s", response.status_code)
        raise JiraError(f"tracker returned {response.status_code}")
