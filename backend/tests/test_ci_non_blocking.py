"""A non-blocking CI finding must leave a trace (SCRUM-425).

The E2E job runs with `continue-on-error`, so a failure never reaches the run's conclusion, and the
audit gates stop at high severity, leaving lower advisories silent. These tests keep the two ways out
of that blind spot: the job summary the E2E job writes, the documented list of tolerated findings with
a ticket and an exit criterion, and the merge rule that a red E2E stops a merge.
"""

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"
DEVELOPMENT = ROOT / "docs" / "development.md"
SKILL = ROOT / ".agents" / "skills" / "ci-checks" / "SKILL.md"
QUALITY_GATES = ROOT / ".kiro" / "steering" / "quality-gates.md"

TABLE_ROW = re.compile(r"^\|(?P<cells>.*)\|$")
TICKET = re.compile(r"SCRUM-\d+")
TABLE_HEADING = "### Known non-blocking checks"


def _e2e_job() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["e2e"]


def _summary_step() -> dict:
    steps = [step for step in _e2e_job()["steps"] if "GITHUB_STEP_SUMMARY" in str(step.get("run", ""))]
    assert len(steps) == 1, "the E2E job must write exactly one job summary"
    return steps[0]


def _comment_above(needle: str) -> str:
    """The `#` lines directly above the first line containing `needle`."""
    lines = WORKFLOW.read_text(encoding="utf-8").splitlines()
    index = next(position for position, line in enumerate(lines) if needle in line)
    comment: list[str] = []
    for line in reversed(lines[:index]):
        stripped = line.strip()
        if not stripped.startswith("#"):
            break
        comment.append(stripped)
    return " ".join(reversed(comment))


def _known_non_blocking_rows() -> list[list[str]]:
    """The data rows of the documented exceptions table."""
    text = DEVELOPMENT.read_text(encoding="utf-8")
    section = text[text.index(TABLE_HEADING) :].split("\n### ", 1)[0]
    rows = []
    for line in section.splitlines():
        match = TABLE_ROW.match(line.strip())
        if not match:
            continue
        cells = [cell.strip() for cell in match.group("cells").split("|")]
        if cells[0] == "Check" or all(set(cell) <= set(":- ") for cell in cells):
            continue
        rows.append(cells)
    return rows


def test_the_e2e_job_writes_its_outcome_to_the_run_summary():
    """An `if: always()` summary survives the failure the flag would otherwise swallow."""
    assert _summary_step()["if"] == "always()"


def test_the_summary_reports_the_real_step_outcome():
    summary = _summary_step()
    run_step = next(step for step in _e2e_job()["steps"] if step.get("id"))
    assert run_step["run"] == "npm run e2e"
    assert f"steps.{run_step['id']}.outcome" in summary["run"]


def test_the_summary_names_its_ticket_and_the_artifact_it_points_at():
    run = _summary_step()["run"]
    assert "SCRUM-352" in run
    assert "playwright-artifacts" in run


def test_the_non_blocking_flag_names_its_ticket_and_exit_criterion():
    """A bare `continue-on-error` is indistinguishable from a permanent hole."""
    comment = _comment_above("continue-on-error: true")
    assert TICKET.search(comment), comment
    assert "stable green history" in comment, comment
    assert "branch protection" in comment, comment


def test_the_known_non_blocking_checks_are_documented_with_a_ticket_and_exit():
    rows = _known_non_blocking_rows()
    assert len(rows) >= 3, "list every tolerated finding: E2E, audit floor, unfixed image findings"
    for row in rows:
        assert len(row) == 4, f"expected check, reason, ticket and exit criterion: {row}"
        assert TICKET.search(row[2]), f"name the ticket behind {row[0]}: {row[2]}"
        assert len(row[3].split()) >= 5, f"state what ends the exception for {row[0]}: {row[3]}"


def test_the_e2e_row_points_at_its_ticket_and_its_exit():
    row = next(row for row in _known_non_blocking_rows() if "E2E" in row[0])
    assert "SCRUM-352" in row[2]
    assert "green history" in row[3]


def test_both_rule_files_say_a_red_e2e_stops_a_merge():
    """The job cannot block, so the rule is the only thing that does."""
    for path in (SKILL, QUALITY_GATES):
        assert "red E2E stops a merge" in path.read_text(encoding="utf-8"), path
