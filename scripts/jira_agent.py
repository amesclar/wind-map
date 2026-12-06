"""File and update Jira issues as the agent's own service account (SCRUM-310, SCRUM-313).

The service account cannot sign in to the Jira integration, and its scoped API token is only
accepted by the platform gateway (`https://api.atlassian.com/ex/jira/<cloudId>`), so this script is
the one write path for the agent. Reads may still use the connected integration.

    zsh -ic 'python scripts/jira_agent.py create --summary "..." --description-file - --points 1'
    zsh -ic 'python scripts/jira_agent.py attach SCRUM-123 --file shot.png'

Nothing here is specific to one site or one project. The token, the site, the project it files into and
the field it writes an estimate to all come from the environment, so the same file serves every
repository:

    JIRA_BASE_URL          the site, e.g. https://example.atlassian.net (required)
    JIRA_CLOUD_ID          the gateway id, when it is known and the lookup is not wanted
    JIRA_FEEDBACK_PROJECT  the default project for `create` (required unless --project is given)
    JIRA_ESTIMATE_FIELD    the custom field `--points` writes, e.g. customfield_12345
    JIRA_SYSTEM_FIELD      the custom field `--system` writes, e.g. customfield_10037
    JIRA_SYSTEM_VALUE      the default System value for `create`, when one is wanted
    FREEBUFF_JIRA_KEY      the token by default, or the variable named with `--key-variable`
                           (SCRUM-313, for example `KIRO_JIRA_KEY`), so two bots write as two
                           different accounts

The token comes from the environment and never from the repository. Because the key lives in the
user's shell profile, a non-interactive agent shell has to run this through `zsh -ic`, exactly like
`scripts/rebuild-container.sh` (SCRUM-262).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import httpx

BASE_URL_VARIABLE = "JIRA_BASE_URL"
CLOUD_ID_VARIABLE = "JIRA_CLOUD_ID"
PROJECT_VARIABLE = "JIRA_FEEDBACK_PROJECT"
ESTIMATE_VARIABLE = "JIRA_ESTIMATE_FIELD"
SYSTEM_FIELD_VARIABLE = "JIRA_SYSTEM_FIELD"
SYSTEM_VALUE_VARIABLE = "JIRA_SYSTEM_VALUE"
GATEWAY = "https://api.atlassian.com/ex/jira"
TIMEOUT_SECONDS = 10.0
# The app gives its own feedback upload a minute (SCRUM-219); a screenshot needs the same room.
ATTACH_TIMEOUT_SECONDS = 60.0
DEFAULT_KEY_VARIABLE = "FREEBUFF_JIRA_KEY"
ISSUE_KEY = re.compile(r"[A-Z][A-Z0-9_]*-\d+")


class AgentError(Exception):
    """The request could not be made or Jira rejected it. Carries no response body."""


def cloud_id(base_url: str, transport: httpx.BaseTransport | None = None) -> str:
    """Return the site's cloud id, which addresses it on the platform gateway."""
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS, transport=transport) as client:
            response = client.get(f"{base_url}/_edge/tenant_info")
    except httpx.HTTPError as exc:
        raise AgentError(f"could not reach {base_url}: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise AgentError(f"could not resolve the cloud id (HTTP {response.status_code})")
    try:
        return str(response.json()["cloudId"])
    except (ValueError, KeyError, TypeError) as exc:
        raise AgentError("the tenant info had no cloud id") from exc


def _rejection(response: httpx.Response) -> str:
    """Name the rejected fields only: Jira's response body is never printed (SCRUM-179)."""
    try:
        body = response.json()
    except ValueError:
        body = None
    errors = body.get("errors") if isinstance(body, dict) else None
    fields = ", ".join(sorted(errors)) if isinstance(errors, dict) else ""
    return f"Jira returned {response.status_code}{f': {fields}' if fields else ''}"


def _issue(body: dict, base_url: str) -> dict[str, str]:
    """Return `{key, url}` for a response that names one issue."""
    key = str(body.get("key", ""))
    if not ISSUE_KEY.fullmatch(key):
        raise AgentError("Jira returned an unexpected issue key")
    return {"key": key, "url": f"{base_url}/browse/{key}"}


class JiraAgent:
    """Jira REST v2 through the gateway, authenticated as the agent service account."""

    def __init__(
        self,
        token: str | None = None,
        base_url: str = "",
        cloud: str | None = None,
        transport: httpx.BaseTransport | None = None,
        key_variable: str = DEFAULT_KEY_VARIABLE,
        system_field: str | None = None,
    ):
        self.key_variable = key_variable
        self._token = (token if token is not None else os.getenv(key_variable, "")).strip()
        if not self._token:
            raise AgentError(f"{key_variable} is not set")
        resolved = (base_url or os.getenv(BASE_URL_VARIABLE, "")).strip()
        if not resolved:
            raise AgentError(f"{BASE_URL_VARIABLE} is not set")
        self.base_url = resolved.rstrip("/")
        self._cloud = cloud if cloud is not None else (os.getenv(CLOUD_ID_VARIABLE, "").strip() or None)
        self._transport = transport
        field = system_field if system_field is not None else os.getenv(SYSTEM_FIELD_VARIABLE, "")
        self.system_field = field.strip() or None

    def _gateway(self) -> str:
        if self._cloud is None:
            self._cloud = cloud_id(self.base_url, self._transport)
        return f"{GATEWAY}/{self._cloud}"

    def _send(self, method: str, path: str, payload: dict | None = None, ok: tuple[int, ...] = (200, 201)) -> dict:
        headers = {"Authorization": f"Bearer {self._token}", "Accept": "application/json"}
        try:
            with httpx.Client(
                base_url=self._gateway(), timeout=TIMEOUT_SECONDS, transport=self._transport, headers=headers
            ) as client:
                response = client.request(method, path, json=payload)
        except httpx.HTTPError as exc:
            raise AgentError(f"Jira request failed: {type(exc).__name__}") from exc
        if response.status_code not in ok:
            raise AgentError(_rejection(response))
        if not response.content:
            return {}
        try:
            return response.json()
        except ValueError as exc:
            raise AgentError("Jira returned a body that is not JSON") from exc

    def myself(self) -> dict:
        """Return the account the token belongs to, so attribution can be checked."""
        return self._send("GET", "/rest/api/2/myself")

    def system_options(self, project: str, issue_type: str) -> dict[str, str]:
        """Return the System options the create screen offers, name to id.

        The ids differ per site, and Jira issues a new one when an option is deleted and re-created, so
        they are read from the create metadata rather than stored here (SCRUM-705). The field endpoints
        answer 401 for the scoped service-account token this script exists to use, which is why the
        option list comes from the create metadata instead.
        """
        if not self.system_field:
            raise AgentError(f"{SYSTEM_FIELD_VARIABLE} is not set, so --system has nowhere to go")
        types = self._send("GET", f"/rest/api/2/issue/createmeta/{project}/issuetypes?maxResults=100")
        type_id = ""
        for candidate in types.get("values") or []:
            name = str(candidate.get("name") or "").strip()
            identifier = str(candidate.get("id") or "").strip()
            if identifier and (name.casefold() == issue_type.strip().casefold() or identifier == issue_type.strip()):
                type_id = identifier
                break
        if not type_id:
            raise AgentError(f"no issue type named {issue_type!r} in {project}")
        meta = self._send("GET", f"/rest/api/2/issue/createmeta/{project}/issuetypes/{type_id}?maxResults=100")
        for field in meta.get("fields") or []:
            if str(field.get("fieldId") or "") != self.system_field:
                continue
            options: dict[str, str] = {}
            for item in field.get("allowedValues") or []:
                name = str(item.get("value") or "").strip()
                identifier = str(item.get("id") or "").strip()
                if name and identifier:
                    options.setdefault(name, identifier)
            if options:
                return options
            break
        raise AgentError(f"{self.system_field} is not offered for {issue_type} in {project}")

    def system_option(self, value: str, project: str, issue_type: str) -> str:
        """Return the id of the System option named `value`, refusing one the screen does not offer."""
        wanted = value.strip()
        options = self.system_options(project, issue_type)
        for name, identifier in options.items():
            if name.casefold() == wanted.casefold():
                return identifier
        available = ", ".join(sorted(options))
        raise AgentError(f"no System value {wanted!r}; available: {available}")

    def create(
        self,
        project: str,
        summary: str,
        description: str = "",
        issue_type: str = "Task",
        points: int | None = None,
        labels: list[str] | None = None,
        parent: str | None = None,
        system: str | None = None,
    ) -> dict[str, str]:
        """File one issue as the agent account and return `{key, url}`."""
        if not project.strip():
            raise AgentError(f"a project is required: pass --project or set {PROJECT_VARIABLE}")
        fields: dict[str, Any] = {
            "project": {"key": project.strip()},
            "summary": summary,
            "issuetype": {"name": issue_type},
        }
        if description:
            fields["description"] = description
        if points is not None:
            estimate = os.getenv(ESTIMATE_VARIABLE, "").strip()
            if not estimate:
                raise AgentError(f"{ESTIMATE_VARIABLE} is not set, so --points has nowhere to go")
            fields[estimate] = points
        if labels:
            fields["labels"] = labels
        if parent:
            fields["parent"] = {"key": parent}
        if system:
            field = self.system_field
            if not field:
                raise AgentError(f"{SYSTEM_FIELD_VARIABLE} is not set, so --system has nowhere to go")
            fields[field] = {"id": self.system_option(system, project.strip(), issue_type)}
        return _issue(self._send("POST", "/rest/api/2/issue", {"fields": fields}, ok=(201,)), self.base_url)

    def comment(self, key: str, body: str) -> dict[str, str]:
        """Add `body` to `key` as the agent account."""
        self._send("POST", f"/rest/api/2/issue/{key}/comment", {"body": body}, ok=(201,))
        return _issue({"key": key}, self.base_url)

    def transition(
        self, key: str, to: str | None = None, transition_id: str | None = None, resolution: str | None = None
    ) -> dict[str, str]:
        """Move `key` to another status, then set `resolution` when asked.

        Transitions with no screen reject a resolution sent with them, so it is written afterwards,
        which is what the integration does (SCRUM-142).
        """
        transitions = self._send("GET", f"/rest/api/2/issue/{key}/transitions").get("transitions") or []
        chosen = _match_transition(transitions, to, transition_id)
        self._send("POST", f"/rest/api/2/issue/{key}/transitions", {"transition": {"id": chosen["id"]}}, ok=(204,))
        if resolution:
            self.set_fields(key, {"resolution": {"name": resolution}})
        status = str((chosen.get("to") or {}).get("name") or chosen.get("name") or "")
        return {"key": key, "status": status, "url": f"{self.base_url}/browse/{key}"}

    def set_fields(self, key: str, fields: dict) -> dict[str, str]:
        """Write raw field values, e.g. an estimate or a resolution."""
        self._send("PUT", f"/rest/api/2/issue/{key}", {"fields": fields}, ok=(200, 204))
        return _issue({"key": key}, self.base_url)

    def attach(self, key: str, path: str, name: str | None = None) -> dict:
        """Upload `path` to `key` as the agent account and return the attachment ids.

        Multipart is the only shape Jira accepts here, which `_send` cannot build. The file is read
        once, and one that is missing or unreadable is reported against `--file` rather than as a
        Jira error. The upload gets its own longer timeout, because a screenshot is larger than a
        JSON body, and it never prints the token or Jira's response body (SCRUM-535).
        """
        file = Path(path)
        try:
            content = file.read_bytes()
        except OSError as exc:
            raise AgentError(f"--file: {exc.strerror or 'cannot read the file'}") from exc
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/json",
            "X-Atlassian-Token": "no-check",
        }
        try:
            with httpx.Client(
                base_url=self._gateway(),
                timeout=ATTACH_TIMEOUT_SECONDS,
                transport=self._transport,
                headers=headers,
            ) as client:
                response = client.post(
                    f"/rest/api/2/issue/{key}/attachments",
                    files={"file": (name or file.name, content)},
                )
        except httpx.HTTPError as exc:
            raise AgentError(f"Jira request failed: {type(exc).__name__}") from exc
        if response.status_code not in (200, 201):
            raise AgentError(_rejection(response))
        try:
            body = response.json()
        except ValueError as exc:
            raise AgentError("Jira returned a body that is not JSON") from exc
        attachments = [
            {"id": str(item.get("id", "")), "filename": str(item.get("filename", ""))}
            for item in body
            if isinstance(item, dict)
        ]
        if not attachments:
            raise AgentError("Jira returned no attachment")
        return {"key": key, "attachments": attachments, "url": f"{self.base_url}/browse/{key}"}

    def link(self, inward: str, outward: str, link_type: str = "Blocks") -> dict[str, str]:
        """Link two issues; for `Blocks` the inward issue is the blocker."""
        payload = {
            "type": {"name": link_type},
            "inwardIssue": {"key": inward},
            "outwardIssue": {"key": outward},
        }
        self._send("POST", "/rest/api/2/issueLink", payload)
        return {"type": link_type, "inward": inward, "outward": outward}


def _match_transition(transitions: list, to: str | None, transition_id: str | None) -> dict:
    """Return the transition named or numbered in the arguments."""
    if transition_id:
        for transition in transitions:
            if str(transition.get("id")) == str(transition_id):
                return transition
        raise AgentError(f"no transition with id {transition_id}")
    wanted = (to or "").strip().lower()
    for transition in transitions:
        if str(transition.get("name", "")).strip().lower() == wanted:
            return transition
    available = ", ".join(sorted(str(transition.get("name")) for transition in transitions))
    raise AgentError(f"no transition named {to!r}; available: {available or 'none'}")


def _read_text(inline: str | None, path: str | None, flag: str) -> str:
    """Return the inline text or the contents of a file, where `-` means standard input."""
    if inline is not None:
        return inline
    if path is None:
        return ""
    if path == "-":
        return sys.stdin.read()
    try:
        return Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        raise AgentError(f"{flag}: {exc.strerror or 'cannot read the file'}") from exc


def _json_object(text: str) -> dict:
    try:
        value = json.loads(text)
    except json.JSONDecodeError as exc:
        raise AgentError("--fields must be a JSON object") from exc
    if not isinstance(value, dict):
        raise AgentError("--fields must be a JSON object")
    return value


def _agent_from_env(key_variable: str = DEFAULT_KEY_VARIABLE) -> JiraAgent:
    return JiraAgent(key_variable=key_variable)


def _text_options(parser: argparse.ArgumentParser, name: str, help_text: str) -> None:
    """Add a `--<name>` / `--<name>-file` pair, where `-` reads standard input."""
    group = parser.add_mutually_exclusive_group()
    group.add_argument(f"--{name}", help=help_text)
    group.add_argument(f"--{name}-file", help=f"Read the {name} from this file, or from stdin with '-'", default=None)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="jira_agent", description="File and update Jira as the agent account.")
    commands = parser.add_subparsers(dest="command", required=True)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        "--key-variable",
        default=DEFAULT_KEY_VARIABLE,
        help=f"Environment variable holding the token (default {DEFAULT_KEY_VARIABLE}).",
    )

    commands.add_parser("myself", parents=[common], help="Show the account the token belongs to.")

    create = commands.add_parser("create", parents=[common], help="File one issue.")
    create.add_argument(
        "--project",
        default=os.getenv(PROJECT_VARIABLE, ""),
        help=f"Project key (default: ${PROJECT_VARIABLE}).",
    )
    create.add_argument("--summary", required=True)
    create.add_argument("--type", dest="issue_type", default="Task")
    create.add_argument("--points", type=int)
    create.add_argument("--label", action="append", default=[])
    create.add_argument("--parent", help="Epic key, when the issue is a child.")
    create.add_argument(
        "--system",
        default=os.getenv(SYSTEM_VALUE_VARIABLE, ""),
        help=f"System value this ticket belongs to (default: ${SYSTEM_VALUE_VARIABLE}).",
    )
    _text_options(create, "description", "Issue description, as plain text.")

    comment = commands.add_parser("comment", parents=[common], help="Add a comment.")
    comment.add_argument("key")
    _text_options(comment, "body", "Comment text.")

    transition = commands.add_parser("transition", parents=[common], help="Move an issue to another status.")
    transition.add_argument("key")
    target = transition.add_mutually_exclusive_group(required=True)
    target.add_argument("--to", help="Transition name, e.g. Done.")
    target.add_argument("--id", dest="transition_id", help="Transition id.")
    transition.add_argument("--resolution", help="Resolution to set after the transition, e.g. Done.")

    field = commands.add_parser("set", parents=[common], help="Write raw field values.")
    field.add_argument("key")
    field.add_argument("--fields", required=True, help="JSON object, e.g. '{\"customfield_12345\": 1}'.")

    attach = commands.add_parser("attach", parents=[common], help="Attach one file to an issue.")
    attach.add_argument("key")
    attach.add_argument("--file", required=True, help="File to upload.")
    attach.add_argument("--name", help="Filename Jira records; defaults to the file's own name.")

    link = commands.add_parser("link", parents=[common], help="Link two issues.")
    link.add_argument("--inward", required=True, help="For Blocks, the blocker.")
    link.add_argument("--outward", required=True, help="For Blocks, the issue that is blocked.")
    link.add_argument("--type", dest="link_type", default="Blocks")

    return parser


def main(argv: list[str]) -> int:
    args = build_parser().parse_args(argv)
    try:
        agent = _agent_from_env(args.key_variable)
        if args.command == "myself":
            me = agent.myself()
            name = me.get("displayName") or me.get("emailAddress") or "unknown"
            print(f"{name} <{me.get('emailAddress', '')}> {me.get('accountId', '')}".strip())
        elif args.command == "create":
            result = agent.create(
                project=args.project,
                summary=args.summary,
                description=_read_text(args.description, args.description_file, "--description"),
                issue_type=args.issue_type,
                points=args.points,
                labels=args.label,
                parent=args.parent,
                system=args.system,
            )
            print(f"{result['key']} {result['url']}")
        elif args.command == "comment":
            result = agent.comment(args.key, _read_text(args.body, args.body_file, "--body"))
            print(f"{result['key']} {result['url']}")
        elif args.command == "transition":
            result = agent.transition(args.key, args.to, args.transition_id, args.resolution)
            print(f"{result['key']} -> {result['status']} {result['url']}")
        elif args.command == "set":
            result = agent.set_fields(args.key, _json_object(args.fields))
            print(f"{result['key']} {result['url']}")
        elif args.command == "attach":
            result = agent.attach(args.key, args.file, args.name)
            ids = ", ".join(item["id"] for item in result["attachments"])
            print(f"{result['key']}: {len(result['attachments'])} file(s) attached: {ids}")
        else:
            result = agent.link(args.inward, args.outward, args.link_type)
            print(f"{result['type']}: {result['inward']} -> {result['outward']}")
    except AgentError as exc:
        print(f"jira_agent: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
