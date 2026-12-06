"""The feedback tool's settings, built from this app's own configuration (SCRUM-652).

The tool at `feedback/api` is copied verbatim from `feedback-v0.1.0` and pinned in `tools.lock`; it
takes its settings through a loader the app supplies. The loader below is the wiring, and it keeps
wind-map's values: its SCRUM default project, its one label, its per-address and global caps, its
request and body caps and its proxy rules. Nothing site-specific is compiled into the copied tree.
"""

from backend.app import config
from feedback.api.config import Settings

# The reported types the form offers and the issue type each one files as. A project that does not
# offer Bug is retried once as the fallback inside the tool (SCRUM-219).
ISSUE_TYPES = {"bug": "Bug", "new feature": "Task", "comment": "Task"}
FALLBACK_ISSUE_TYPE = "Task"


def load() -> Settings:
    """This request's settings; called per request, so a test can patch `config` and be seen."""
    return Settings(
        base_url=config.JIRA_BASE_URL,
        email=config.JIRA_EMAIL,
        token=config.JIRA_API_TOKEN,
        project=config.JIRA_FEEDBACK_PROJECT,
        labels=(config.FEEDBACK_LABEL,),
        issue_types=dict(ISSUE_TYPES),
        fallback_issue_type=FALLBACK_ISSUE_TYPE,
        max_per_hour=config.FEEDBACK_MAX_PER_HOUR,
        global_max_per_hour=config.FEEDBACK_GLOBAL_MAX_PER_HOUR,
        max_files=config.FEEDBACK_MAX_FILES,
        max_file_bytes=config.FEEDBACK_MAX_FILE_BYTES,
        max_files_bytes=config.FEEDBACK_MAX_FILES_BYTES,
        max_request_bytes=config.FEEDBACK_MAX_REQUEST_BYTES,
        max_body_bytes=config.FEEDBACK_MAX_BODY_BYTES,
        timeout_seconds=config.JIRA_TIMEOUT_SECONDS,
        trusted_proxy_hops=config.TRUSTED_PROXY_HOPS,
        trusted_proxy_ips=tuple(sorted(config.TRUSTED_PROXY_IPS)),
    )
