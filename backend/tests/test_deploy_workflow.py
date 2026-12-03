"""The Cloud Run deploy workflow keeps every runtime secret (SCRUM-190) and deploys only on purpose (SCRUM-223)."""

from pathlib import Path

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "deploy-cloud-run.yml"


def _line_containing(text: str, needle: str) -> str:
    matches = [line for line in text.splitlines() if needle in line]
    assert len(matches) == 1, f"expected exactly one line with {needle!r}, found {len(matches)}"
    return matches[0]


def test_deploy_injects_every_runtime_secret():
    """A deploy that names only some secrets detaches the rest from the service."""
    secrets_line = _line_containing(WORKFLOW.read_text(encoding="utf-8"), "--set-secrets=")

    for secret in ("CARTO_API_KEY", "JIRA_API_TOKEN", "GCP_MAP_KEY"):
        assert f"{secret}={secret}:latest" in secrets_line


def test_deploy_attaches_no_password_secret():
    """The app is open (SCRUM-514), so the retired shared password must not come back."""
    assert "APP_PASSWORD" not in WORKFLOW.read_text(encoding="utf-8")


def test_deploy_passes_the_jira_settings_feedback_needs():
    env_line = _line_containing(WORKFLOW.read_text(encoding="utf-8"), "--set-env-vars=")

    assert "LITESTREAM_BUCKET=$LITESTREAM_BUCKET" in env_line
    assert "JIRA_BASE_URL=$JIRA_BASE_URL" in env_line
    assert "JIRA_EMAIL=$JIRA_EMAIL" in env_line


def test_deploy_waits_for_readiness_and_the_expected_version():
    """SCRUM-350: liveness alone passed a deploy whose database restore or land mask had failed."""
    text = WORKFLOW.read_text(encoding="utf-8")
    smoke = text.split("Smoke test the deployment", 1)[1]

    assert "/api/ready" in smoke
    assert "/api/health" not in smoke
    assert 'version="$(cat VERSION)"' in smoke
    assert 'grep -q "\\"version\\":\\"$version"' in smoke
    assert '"status":"ok"' in smoke


def test_only_master_deploys_automatically():
    """A merge into develop rebuilds the local container; it must not replace the public service."""
    text = WORKFLOW.read_text(encoding="utf-8")
    on_block = text.split("\non:", 1)[1].split("\nconcurrency:", 1)[0]

    assert "master" in on_block
    assert "develop" not in on_block
    assert "workflow_dispatch" in on_block


def test_jira_settings_are_defined_in_the_workflow_env():
    """The variables the deploy step interpolates have to exist, or the deploy sends empty values."""
    text = WORKFLOW.read_text(encoding="utf-8")

    assert "JIRA_BASE_URL: https://" in text
    assert "JIRA_EMAIL: " in text
