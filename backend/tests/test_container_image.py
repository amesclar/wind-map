"""SCRUM-354: the shipped image runs the app as a fixed, unprivileged user.

A source-level check keeps the guarantee cheap: the Docker job in CI additionally proves the built
image reports the uid, but this test names the instruction that went missing.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCKERFILE = ROOT / "Dockerfile"
RUNTIME_UID = "10001"


def _runtime_stage() -> str:
    """The Dockerfile from its `AS runtime` stage to the end of the file."""
    text = DOCKERFILE.read_text(encoding="utf-8")
    match = re.search(r"(?m)^FROM\s+\S+\s+AS\s+runtime\s*$", text)
    assert match, "the Dockerfile has no `AS runtime` stage"
    return text[match.end() :]


def test_runtime_stage_drops_root():
    users = re.findall(r"(?m)^USER\s+(\S+)", _runtime_stage())
    assert users == [f"{RUNTIME_UID}:{RUNTIME_UID}"]


def test_no_stage_of_the_image_runs_as_root():
    text = DOCKERFILE.read_text(encoding="utf-8")
    for value in re.findall(r"(?m)^USER\s+(\S+)", text):
        assert value != "root"
        assert not value.startswith("0")


def test_the_runtime_user_is_created_as_a_system_account():
    stage = _runtime_stage()
    assert re.search(r"addgroup -g 10001 -S windmap", stage)
    assert re.search(r"adduser -u 10001 -S -G windmap", stage)


def test_the_app_tree_is_handed_over_before_the_user_is_set():
    stage = _runtime_stage()
    assert re.search(r"(?m)^RUN chown -R 10001:10001 /app$", stage)
    assert stage.index("RUN chown -R 10001:10001 /app") < stage.index(f"USER {RUNTIME_UID}")
    # The drop has to happen after every copy, or the files stay root-owned.
    assert stage.index("COPY backend /app/backend") < stage.index(f"USER {RUNTIME_UID}")
    assert stage.index("COPY --from=frontend-builder /build/dist /app/static") < stage.index(f"USER {RUNTIME_UID}")


def test_the_user_is_set_before_the_entrypoint_start():
    stage = _runtime_stage()
    assert stage.index(f"USER {RUNTIME_UID}") < stage.index("ENTRYPOINT")
