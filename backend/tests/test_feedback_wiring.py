"""The feedback route as wind-map wires it (SCRUM-652).

The tool copied at `feedback-v0.1.0` owns the form rules, the caps, the attachments and the Jira
write, and its own suite proves them in repo-tools. What is this app's, and what these tests keep, is
the mounting: the same `/api/feedback` paths, the loader that hands the tool wind-map's SCRUM project,
its one label and its caps, the `extra` object the map zoom travels in, and the `/api/config` flag.
"""

import pytest

import feedback.api.jira as tool_jira
from backend.app import config, feedback_settings

VALID = {
    "type": "bug",
    "subject": "Map will not load",
    "comments": "It stays blank after I pan.",
    "contact_email": "sailor@example.com",
    "app_version": "0.9.2-2af202f",
    "timezone": "America/Los_Angeles",
    "user_agent": "Mozilla/5.0 (Test)",
}


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(config, "JIRA_BASE_URL", "https://example.atlassian.net")
    monkeypatch.setattr(config, "JIRA_EMAIL", "bot@example.com")
    monkeypatch.setattr(config, "JIRA_API_TOKEN", "secret-token")
    monkeypatch.setattr(config, "JIRA_FEEDBACK_PROJECT", "SCRUM")


def test_the_route_is_mounted_where_the_frontend_calls_it(client):
    response = client.get("/api/feedback")
    assert response.status_code == 200
    assert response.json() == {"enabled": True, "missing": []}


def test_capability_names_the_missing_variables(client, monkeypatch):
    monkeypatch.setattr(config, "JIRA_BASE_URL", "")
    monkeypatch.setattr(config, "JIRA_EMAIL", "")
    monkeypatch.setattr(config, "JIRA_API_TOKEN", "")
    assert client.get("/api/feedback").json() == {
        "enabled": False,
        "missing": ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    }


def test_a_submission_is_503_when_unconfigured(client, monkeypatch):
    monkeypatch.setattr(config, "JIRA_API_TOKEN", "")
    response = client.post("/api/feedback", json=VALID)
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "feedback_unavailable"


def test_the_loader_keeps_the_apps_own_settings():
    settings = feedback_settings.load()
    assert settings.project == "SCRUM"
    assert settings.labels == ("in-app-feedback",)
    assert settings.issue_types == {"bug": "Bug", "new feature": "Task", "comment": "Task"}
    assert settings.fallback_issue_type == "Task"
    assert settings.max_per_hour == config.FEEDBACK_MAX_PER_HOUR
    # Four times the per-address cap, as the app has always set the global one (SCRUM-298).
    assert settings.global_max_per_hour == config.FEEDBACK_MAX_PER_HOUR * 4
    assert settings.max_files == config.FEEDBACK_MAX_FILES
    assert settings.max_files_bytes == config.FEEDBACK_MAX_FILES_BYTES
    assert settings.max_request_bytes == config.FEEDBACK_MAX_REQUEST_BYTES
    assert settings.max_body_bytes == config.FEEDBACK_MAX_BODY_BYTES
    assert settings.timeout_seconds == config.JIRA_TIMEOUT_SECONDS


def test_the_map_zoom_reaches_the_issue_as_extra(client, monkeypatch):
    seen: dict = {}

    async def fake_create(subject, description, feedback_type, settings=None):
        seen.update(subject=subject, description=description, kind=feedback_type, settings=settings)
        return {
            "issue_key": "SCRUM-900",
            "issue_url": "https://example.atlassian.net/browse/SCRUM-900",
        }

    monkeypatch.setattr(tool_jira, "create_feedback_issue", fake_create)
    response = client.post("/api/feedback", json={**VALID, "extra": {"map_zoom": 11}})

    assert response.status_code == 201
    assert response.json() == {
        "issue_key": "SCRUM-900",
        "issue_url": "https://example.atlassian.net/browse/SCRUM-900",
    }
    # wind-map's own fields arrive as the tool's `extra` object, on the issue as one more line.
    assert seen["settings"].project == "SCRUM"
    assert seen["settings"].labels == ("in-app-feedback",)
    assert "map_zoom: 11" in seen["description"]
    assert "App version: 0.9.2-2af202f" in seen["description"]
    assert seen["subject"] == "Map will not load"


def test_the_config_endpoint_still_reports_the_flag(client, monkeypatch):
    assert client.get("/api/config").json()["feedback_enabled"] is True
    monkeypatch.setattr(config, "JIRA_API_TOKEN", "")
    assert client.get("/api/config").json()["feedback_enabled"] is False
