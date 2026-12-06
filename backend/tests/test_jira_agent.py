"""The System field is written from the field's own options, never from a stored id (SCRUM-703).

`scripts/jira_agent.py` is the agent's only write path, so a ticket it files has to record the
repository that owns the work without the caller knowing Jira's option ids. Those ids differ per site,
and Jira issues a new one when an option is deleted and re-created, so the script resolves the name
against the options the field offers and refuses one that is not among them.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[2]
SYSTEM_FIELD = "customfield_10037"
# The gateway prefix httpx merges every request path onto, so the tests can match the API path alone.
GATEWAY_PATH = "/ex/jira/test-cloud"
# Deliberately not the id this site uses: a hardcoded 10059 would fail the first test.
WIND_MAP_ID = "555001"
AI_RULES_ID = "555002"


def _load_script() -> Any:
    spec = importlib.util.spec_from_file_location("jira_agent", ROOT / "scripts" / "jira_agent.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("scripts/jira_agent.py cannot be loaded")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


jira_agent = _load_script()


def _subscribe(calls: list[tuple[str, str, dict]], options: list[dict[str, str]]):
    """Answer the System field's metadata and the create call, recording every request."""

    def handle(request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix(GATEWAY_PATH)
        calls.append((request.method, path, json.loads(request.content) if request.content else {}))
        if request.method == "GET" and path == f"/rest/api/2/field/{SYSTEM_FIELD}/context":
            return httpx.Response(200, json={"values": [{"id": "10001"}]})
        if request.method == "GET" and path == f"/rest/api/2/field/{SYSTEM_FIELD}/context/10001/option":
            return httpx.Response(200, json={"values": options})
        if request.method == "POST" and path == "/rest/api/2/issue":
            return httpx.Response(201, json={"key": "SCRUM-999"})
        return httpx.Response(404, json={"errorMessages": ["not part of this test"]})

    return handle


def _agent(calls: list, options: list, system_field: str | None = SYSTEM_FIELD):
    return jira_agent.JiraAgent(
        token="test-token",
        base_url="https://example.atlassian.net",
        cloud="test-cloud",
        transport=httpx.MockTransport(_subscribe(calls, options)),
        system_field=system_field,
    )


def _created_fields(calls: list) -> dict:
    posts = [body for method, path, body in calls if (method, path) == ("POST", "/rest/api/2/issue")]
    assert len(posts) == 1, "exactly one ticket is filed"
    return posts[0]["fields"]


def test_create_writes_the_option_id_the_field_offers():
    calls: list[tuple[str, str, dict]] = []
    agent = _agent(calls, [{"id": WIND_MAP_ID, "value": "wind-map"}, {"id": AI_RULES_ID, "value": "ai-rules"}])

    created = agent.create(project="SCRUM", summary="A ticket", system="wind-map")

    assert created["key"] == "SCRUM-999"
    assert _created_fields(calls)[SYSTEM_FIELD] == {"id": WIND_MAP_ID}


def test_create_matches_the_name_regardless_of_case_and_spacing():
    calls: list[tuple[str, str, dict]] = []
    agent = _agent(calls, [{"id": WIND_MAP_ID, "value": "wind-map"}])

    agent.create(project="SCRUM", summary="A ticket", system=" Wind-Map ")

    assert _created_fields(calls)[SYSTEM_FIELD] == {"id": WIND_MAP_ID}


def test_create_refuses_a_value_the_field_does_not_offer():
    calls: list[tuple[str, str, dict]] = []
    agent = _agent(calls, [{"id": WIND_MAP_ID, "value": "wind-map"}])

    with pytest.raises(jira_agent.AgentError, match=r"no System value 'no-such-repo'; available: wind-map"):
        agent.create(project="SCRUM", summary="A ticket", system="no-such-repo")

    assert [call for call in calls if call[0] == "POST"] == [], "no ticket is filed for an unknown value"


def test_system_without_the_field_is_refused():
    calls: list[tuple[str, str, dict]] = []
    agent = _agent(calls, [], system_field="")

    with pytest.raises(jira_agent.AgentError, match="JIRA_SYSTEM_FIELD is not set"):
        agent.create(project="SCRUM", summary="A ticket", system="wind-map")

    assert [call for call in calls if call[0] == "POST"] == []


def test_create_without_a_system_value_writes_no_field():
    calls: list[tuple[str, str, dict]] = []
    agent = _agent(calls, [{"id": WIND_MAP_ID, "value": "wind-map"}])

    agent.create(project="SCRUM", summary="A ticket")

    assert SYSTEM_FIELD not in _created_fields(calls)
