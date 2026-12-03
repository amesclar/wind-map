"""CI fails on development-dependency advisories too (SCRUM-419).

cross-spawn sat in the Dependabot queue for a week because the full npm audit was informational and
the Python development requirements were audited by nothing. These tests keep both gates able to fail.
"""

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "ci.yml"


def _audit_steps(job: str) -> list[dict]:
    workflow = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    return [step for step in workflow["jobs"][job]["steps"] if "audit" in str(step.get("name", "")).lower()]


def test_frontend_audits_the_whole_dependency_tree():
    """--omit=dev hides exactly the tooling advisories this gate exists to catch."""
    commands = [step.get("run", "") for step in _audit_steps("frontend")]

    assert any("npm audit" in command and "--omit=dev" not in command for command in commands)


def test_backend_audits_runtime_and_development_requirements():
    commands = [step.get("run", "") for step in _audit_steps("backend")]

    assert "pip-audit -r requirements.txt" in commands
    assert "pip-audit -r requirements-dev.txt" in commands


def test_no_audit_step_is_allowed_to_fail_softly():
    """An advisory that only prints in the log is how the cross-spawn finding went unnoticed."""
    for job in ("backend", "frontend"):
        for step in _audit_steps(job):
            assert "continue-on-error" not in step, step.get("name")
            assert "if" not in step, step.get("name")
