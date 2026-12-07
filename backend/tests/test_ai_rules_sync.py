"""The AI tool rule files must be generated from the pinned rule layers (SCRUM-119, SCRUM-421).

Covers the move from the bespoke sync script to the shared generator: every target carries the complete
body, the vendored core and profile are the ones the pinned tag shipped, the Freebuff copy keeps its
inventory and its 64,000-character limit, and `check` fails on the three states the design promised to
refuse — a hand-edited vendored file, an override upstream did not open, and a stack with no profile.
"""

import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# The tiering SCRUM-160 introduced and SCRUM-337 removed; none of it may come back by accident.
REMOVED_TIERING = (
    "ALWAYS_ON",
    "SITUATIONAL",
    "DEVIN_RULES_DIR",
    "DEVIN_HOOKS",
    "AGENTS_MD_BUDGET_BYTES",
    "DEVIN_RULE_LIMIT_CHARS",
    "DEVIN_INJECTION_LIMIT_BYTES",
)

CORE = {
    "01-git.md": "<!-- rule: git -->\n# Git\n\n- A ticket before the branch, keyed {project_key}.\n",
    "02-tests.md": "<!-- rule: tests -->\n# Tests\n\n- The gates exit 0, with coverage at {backend_coverage}.\n",
}
PROFILE = "<!-- profile: python -->\n# Python\n\nGates: `pytest`.\n"
APPROVED = "https://github.com/acme/ai-rules/issues/12"
OVERRIDE_TEXT = "# Test rules\n\n- Every endpoint has a contract test.\n"


def _load():
    spec = importlib.util.spec_from_file_location("rules", ROOT / "scripts" / "rules.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _consumer(tmp_path, *, stack="python", params=None, overrides=None, core=None, targets=None, manifest=None):
    """Write a throwaway upstream and consumer pair, and return the consumer's root."""
    upstream = tmp_path / "upstream"
    files = dict(CORE if core is None else core)
    for name, text in files.items():
        _write(upstream / "core" / name, text)
    _write(upstream / "profiles" / "python.md", PROFILE)
    data = {
        "version": "0.2.0",
        "generator": "0.1.0",
        "core": sorted(files),
        "profiles": ["python"],
        "overridable": ["tests"],
        "params": {
            "project_key": {"type": "string", "required": True},
            "backend_coverage": {"type": "integer", "min": 80, "default": 90},
        },
    }
    data.update(manifest or {})
    _write(upstream / "manifest.json", json.dumps(data, indent=2) + "\n")
    root = tmp_path / "consumer"
    config = {
        "upstream": str(upstream),
        "ref": "v0.2.0",
        "stack": stack,
        "params": {"project_key": "TEST", "backend_coverage": 90},
        "targets": targets or [{"path": "AGENTS.md", "variant": "rules"}],
        "overrides": overrides or [],
    }
    if params is not None:
        config["params"] = params
    _write(root / "rules.json", json.dumps(config, indent=2) + "\n")
    return root


def _synced(tmp_path, **options):
    """Return a consumer that has been vendored and rendered once."""
    root = _consumer(tmp_path, **options)
    _load().sync(root)
    return root


def _reconfig(root, **changes):
    """Change `rules.json` the way a later pull request would, leaving the tree as it was."""
    path = root / "rules.json"
    config = json.loads(path.read_text(encoding="utf-8"))
    config.update(changes)
    _write(path, json.dumps(config, indent=2) + "\n")


def _override(base_sha, *, rule="tests", **extra):
    return {
        "rule": rule,
        "text": OVERRIDE_TEXT,
        "by": ".rules/group/api.md",
        "approved": APPROVED,
        "base_sha": base_sha,
        **extra,
    }


def test_check_passes_on_the_committed_tree():
    problems, warnings = _load().check(ROOT)
    assert problems == []
    assert warnings == []


def test_no_removed_tiering_or_devin_rule_files_come_back():
    rules = _load()
    for name in REMOVED_TIERING:
        assert not hasattr(rules, name), f"{name} belongs to the removed Devin tiering (SCRUM-337)"
    assert not any(".devin" in target["path"] for target in rules.targets(rules.load_config(ROOT)))
    assert not (ROOT / ".devin").exists(), "SCRUM-337 removed the Devin rules and hook"


def test_every_target_carries_every_layer():
    rules = _load()
    config = rules.load_config(ROOT)
    wanted = {target["path"] for target in rules.targets(config)}
    outputs, _ = rules.render_targets(ROOT)
    # `render_targets` also returns the human pages under docs/rules/, one per layer, which carry one
    # layer each by design; the whole-body contract is about the machine targets.
    outputs = {
        rules._label(path, ROOT): content for path, content in outputs.items() if rules._label(path, ROOT) in wanted
    }
    assert "AGENTS.md" in outputs and ".freebuff/rules.md" in outputs
    local = sorted((ROOT / rules.LOCAL_DIR).glob("*.md"))
    assert local, "the local layer is empty"
    for label, content in outputs.items():
        for path in local:
            assert path.read_text(encoding="utf-8").strip() in content, f"{label} is missing {path.name}"
        assert "# Git, tickets and branches" in content, f"{label} is missing the vendored core"
        assert "## Gates" in content, f"{label} is missing the stack profile"


def test_parameters_are_substituted_and_none_is_left_behind():
    content = (ROOT / "AGENTS.md").read_text(encoding="utf-8")
    assert "{project_key}" not in content
    assert "{backend_coverage}" not in content
    assert "SCRUM-123" in content
    # From v0.2.4 the core names the gate's parameter instead of substituting its number, so that a
    # copy without a frontend gate can set only the gate it has. The rendered target must still name
    # the gate this repository declares.
    assert "`backend_coverage`" in content


def test_no_wind_map_value_reaches_the_vendored_upstream_text():
    """A local value is a parameter upstream, never a literal (SCRUM-426)."""
    rules = _load()
    forbidden = ("SCRUM", "develop", "master", "5005", "CARTO", "wind-map", "fail_under")
    for path in sorted((ROOT / rules.CORE_DIR).glob("*.md")) + [ROOT / rules.STACK_PATH]:
        text = path.read_text(encoding="utf-8")
        leaked = [word for word in forbidden if re.search(rf"\b{re.escape(word)}\b", text)]
        assert leaked == [], f"{path.name} carries repository-specific words: {leaked}"


def test_the_upstream_is_not_copied_into_this_tree():
    """One source: the published repository, vendored at the tag it names (SCRUM-426)."""
    rules = _load()
    assert "://" in rules.load_config(ROOT)["upstream"], "the copy must pin the published upstream"
    assert not (ROOT / "ai-rules").exists(), "ai-rules/ is a second source; it belongs upstream only"


def test_freebuff_rules_keep_the_inventory_and_fit_the_limit():
    rules = _load()
    config = rules.load_config(ROOT)
    target = next(item for item in rules.targets(config) if item["variant"] == "freebuff")
    content = (ROOT / target["path"]).read_text(encoding="utf-8")
    assert len(content) <= target["limit"]
    for path in sorted((ROOT / ".agents" / "skills").glob("*/SKILL.md")):
        fields = rules.read_skill(path)
        assert fields["name"] in content
        assert fields["description"] in content
    assert ".kiro/hooks/rebuild-wind-map.json" in content


def test_render_fails_when_a_target_breaks_its_limit(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, targets=[{"path": "AGENTS.md", "variant": "freebuff", "limit": 10, "inventory": {}}])
    problems, _ = _load().check(root)
    assert any("limit is 10" in problem for problem in problems)


def test_check_fails_on_a_hand_edited_generated_file(tmp_path):
    root = _synced(tmp_path)
    with (root / "AGENTS.md").open("a", encoding="utf-8") as handle:
        handle.write("\n- A rule nobody rendered.\n")
    problems, _ = _load().check(root)
    assert any(problem.startswith("AGENTS.md is out of date") for problem in problems)


def test_check_fails_on_a_hand_edited_vendored_core(tmp_path):
    root = _synced(tmp_path)
    with (root / ".rules" / "core" / "02-tests.md").open("a", encoding="utf-8") as handle:
        handle.write("\n- Weakened by hand.\n")
    problems, _ = _load().check(root)
    assert any(problem == "vendored core edited by hand: 02-tests.md" for problem in problems)


def test_check_fails_on_an_override_upstream_did_not_open(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, overrides=[_override("0" * 64, rule="git")])
    problems, _ = _load().check(root)
    assert "rule is not overridable upstream: git" in problems


def test_check_fails_on_an_override_with_no_approval(tmp_path):
    root = _synced(tmp_path)
    override = _override("0" * 64)
    override.pop("approved")
    _reconfig(root, overrides=[override])
    problems, _ = _load().check(root)
    assert "override for 'tests' has no approved" in problems


def test_check_accepts_an_approved_override_and_renders_its_provenance(tmp_path):
    rules = _load()
    root = _synced(tmp_path)
    base_sha = rules._sha256(root / ".rules" / "core" / "02-tests.md")
    _reconfig(root, overrides=[_override(base_sha)])
    outputs, _ = rules.render_targets(root)
    rules._write(root, outputs)
    problems, warnings = rules.check(root)
    assert problems == [] and warnings == []
    content = (root / "AGENTS.md").read_text(encoding="utf-8")
    assert "Every endpoint has a contract test." in content
    assert f"<!-- overridden: tests by .rules/group/api.md ({APPROVED}) -->" in content
    assert "- The gates exit 0, with coverage at 90." not in content


def test_check_warns_when_an_upstream_change_shadows_an_approved_override(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, overrides=[_override("1" * 64)])
    _load().main(["render"], root=root)
    problems, warnings = _load().check(root)
    assert problems == []
    assert warnings == [f"warning: tests changed upstream since the override was approved ({APPROVED}); re-check it"]


def test_check_fails_on_a_parameter_below_its_floor(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, params={"project_key": "TEST", "backend_coverage": 50})
    problems, _ = _load().check(root)
    assert "parameter 'backend_coverage' is 50; the upstream floor is 80" in problems


def test_check_fails_on_an_unknown_parameter(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, params={"project_key": "TEST", "backend_coverge": 90})
    problems, _ = _load().check(root)
    assert "unknown parameter in rules.json: backend_coverge" in problems


def test_check_fails_on_a_missing_required_parameter(tmp_path):
    root = _synced(tmp_path)
    _reconfig(root, params={"backend_coverage": 90})
    problems, _ = _load().check(root)
    assert "parameter 'project_key' is required by the upstream manifest" in problems


def test_check_fails_on_an_unknown_stack_and_a_hand_written_profile_recovers_it(tmp_path):
    rules = _load()
    root = _consumer(tmp_path, stack="ruby")
    rules.sync(root)
    problems, _ = rules.check(root)
    assert problems == ["no stack profile for 'ruby': the gates are undefined"]
    _write(root / rules.STACK_PATH, "# Ruby\n\n## Gates\n\n`bundle exec rspec`.\n")
    rules.sync(root)
    problems, warnings = rules.check(root)
    assert problems == []
    assert warnings == [f"warning: {rules.STACK_PATH} is hand-written; propose it upstream as a profile"]


def test_sync_refuses_a_tag_the_upstream_is_not_at(tmp_path):
    rules = _load()
    root = _consumer(tmp_path)
    try:
        rules.sync(root, "v9.9.9")
    except rules.RulesError as error:
        assert "v9.9.9" in str(error)
    else:
        raise AssertionError("sync accepted a tag the upstream directory does not carry")
