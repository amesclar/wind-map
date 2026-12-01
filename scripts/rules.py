"""Render the AI tool rule files from the pinned rule layers (SCRUM-421).

The rules are layered, and this script is the only thing that reads all of them:

  - `.rules/core/*.md`   vendored from the upstream `ai-rules` repository at the tag named in
                         `rules.json`; byte-identical to the tag, never edited here.
  - `.rules/stack.md`    the upstream profile for the stack this repository selected. It holds the
                         toolchain commands the stack-blind core leaves to "your gates".
  - `.rules/group/*.md`  rules this development group added on top of the core.
  - `.rules/local/*.md`  rules only this repository needs.

`rules.json` is the state of the copy: the upstream, the pinned ref, the stack, the parameters, the
targets and the declared overrides. `.rules/upstream.json` is the upstream manifest at that tag with the
sha256 of every vendored file, and it is the only place an override permission or a parameter floor is
read from, so a copy cannot grant itself a permission the pinned upstream version did not ship.

The core and profile layers are parameterized (`{project_key}`, `{trunk}`, ...); group and local text is
inserted verbatim, so braces there mean what they say.

Usage:
    python scripts/rules.py sync [REF]   # vendor REF (default: the pinned one), then render
    python scripts/rules.py render       # rewrite every generated target
    python scripts/rules.py check        # exit 1 on drift, a bad override, a bad parameter or no stack
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from pathlib import Path

GENERATOR_VERSION = "0.1.0"
ROOT = Path(__file__).resolve().parents[1]

CONFIG = Path("rules.json")
CORE_DIR = Path(".rules/core")
STACK_PATH = Path(".rules/stack.md")
MANIFEST_PATH = Path(".rules/upstream.json")
GROUP_DIR = Path(".rules/group")
LOCAL_DIR = Path(".rules/local")

CONFIG_KEYS = {"$comment", "upstream", "ref", "stack", "params", "targets", "overrides", "note"}
REQUIRED_KEYS = ("upstream", "ref", "stack", "params", "targets")

PLACEHOLDER = re.compile(r"\{([a-z][a-z0-9_]*)\}")
RULE_ID = re.compile(r"<!--\s*rule:\s*([a-z][a-z0-9-]*)\s*-->")

USAGE = "usage: python scripts/rules.py [sync [REF] | render | check]"

HEADER = """\
<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: the .rules/ layers (core at {upstream} {ref}, stack {stack}, then group and local).
     Change a rule there, then run: python scripts/rules.py render -->

# Project rules for AI coding tools

You must follow every rule below for every task, without waiting to be asked. Every agent tool this
repository supports reads the same generated body.
"""


class RulesError(Exception):
    """A configuration or source problem that stops render or sync."""


def _read_json(path: Path) -> dict:
    """Return the JSON object at `path`, or raise a RulesError naming it."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise RulesError(f"{path} does not exist") from error
    except json.JSONDecodeError as error:
        raise RulesError(f"{path} is not valid JSON: {error}") from error


def _sha256(path: Path) -> str:
    """Return the hex sha256 of a file."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _label(path: Path, root: Path = ROOT) -> str:
    """Return a path relative to the project root, or the path itself when it is outside it."""
    try:
        return str(path.relative_to(root))
    except ValueError:
        return str(path)


def _version(value: object) -> tuple[int, ...]:
    """Return `'1.2.3'` as `(1, 2, 3)`, for a generator floor comparison."""
    return tuple(int(part) for part in re.findall(r"\d+", str(value)))


def _substitute(text: str, params: dict[str, str]) -> str:
    """Fill the placeholders of a parameterized layer, failing on one the manifest does not declare."""

    def replace(match: re.Match) -> str:
        name = match.group(1)
        if name not in params:
            raise RulesError(f"unknown parameter '{name}' in the rule text")
        return params[name]

    return PLACEHOLDER.sub(replace, text)


def load_config(root: Path = ROOT) -> dict:
    """Return `rules.json`, validated for the keys every command needs."""
    config = _read_json(root / CONFIG)
    missing = [key for key in REQUIRED_KEYS if key not in config]
    if missing:
        raise RulesError(f"{CONFIG} is missing {', '.join(missing)}")
    unknown = sorted(set(config) - CONFIG_KEYS)
    if unknown:
        raise RulesError(f"unknown key in {CONFIG}: {', '.join(unknown)}")
    return config


def load_upstream(root: Path = ROOT) -> dict:
    """Return the vendored upstream manifest, which `sync` writes."""
    path = root / MANIFEST_PATH
    if not path.is_file():
        raise RulesError(f"{MANIFEST_PATH} is missing. Run: python scripts/rules.py sync")
    return _read_json(path)


def targets(config: dict) -> list[dict]:
    """Return the target list, allowing a bare path as shorthand for the `rules` variant."""
    result = []
    for entry in config["targets"]:
        if isinstance(entry, str):
            result.append({"path": entry, "variant": "rules"})
        elif isinstance(entry, dict) and entry.get("path"):
            result.append({"variant": "rules", **entry})
        else:
            raise RulesError(f"a target in {CONFIG} is neither a path nor an object with one")
    return result


def resolve_params(config: dict, manifest: dict) -> dict[str, str]:
    """Return every parameter as text, applying defaults, types and the upstream floors."""
    schema = manifest.get("params", {})
    values = config.get("params", {})
    unknown = sorted(set(values) - set(schema))
    if unknown:
        raise RulesError(f"unknown parameter in {CONFIG}: {', '.join(unknown)}")
    resolved: dict[str, str] = {}
    for name, spec in schema.items():
        if name in values:
            value = values[name]
            if spec.get("type") == "integer":
                if not isinstance(value, int) or isinstance(value, bool):
                    raise RulesError(f"parameter '{name}' must be an integer")
                floor = spec.get("min")
                if floor is not None and value < floor:
                    raise RulesError(f"parameter '{name}' is {value}; the upstream floor is {floor}")
            elif not isinstance(value, str):
                raise RulesError(f"parameter '{name}' must be a string")
            resolved[name] = str(value)
        elif spec.get("required"):
            raise RulesError(f"parameter '{name}' is required by the upstream manifest")
        else:
            resolved[name] = str(spec.get("default", ""))
    return resolved


def stack_text(root: Path, config: dict) -> str:
    """Return the profile for the configured stack, or fail with why the gates are undefined."""
    stack = config.get("stack")
    if not stack:
        raise RulesError("stack is not set in rules.json: the gates are undefined")
    path = root / STACK_PATH
    if not path.is_file():
        raise RulesError(f"no stack profile for '{stack}': the gates are undefined")
    return path.read_text(encoding="utf-8").strip()


def core_rules(root: Path, manifest: dict) -> dict[str, tuple[str, str]]:
    """Return rule id -> (file label, text), in the upstream manifest's order."""
    rules: dict[str, tuple[str, str]] = {}
    for name in manifest.get("core", []):
        path = root / CORE_DIR / name
        if not path.is_file():
            raise RulesError(f"vendored core file is missing: {_label(path, root)}")
        text = path.read_text(encoding="utf-8").strip()
        found = RULE_ID.search(text)
        if not found:
            raise RulesError(f"vendored core file has no rule id: {_label(path, root)}")
        rule = found.group(1)
        if rule in rules:
            raise RulesError(f"two core files carry the rule id '{rule}'")
        rules[rule] = (_label(path, root), text)
    if not rules:
        raise RulesError("the upstream manifest lists no core files")
    return rules


def overrides(root: Path, config: dict, manifest: dict, core: dict[str, tuple[str, str]]) -> tuple[dict, list[str]]:
    """Return the declared overrides and the warnings they raise, or fail on one they may not make."""
    declared: dict[str, dict] = {}
    warnings: list[str] = []
    allowed = set(manifest.get("overridable", []))
    for entry in config.get("overrides", []):
        rule = entry.get("rule", "")
        if rule not in core:
            raise RulesError(f"override names a rule the upstream does not ship: {rule}")
        if rule not in allowed:
            raise RulesError(f"rule is not overridable upstream: {rule}")
        for key in ("text", "by", "approved"):
            if not entry.get(key):
                raise RulesError(f"override for '{rule}' has no {key}")
        base = entry.get("base_sha")
        if not base:
            raise RulesError(f"override for '{rule}' has no base_sha: name the file it was approved against")
        label, _ = core[rule]
        if base != _sha256(root / label):
            warnings.append(
                f"warning: {rule} changed upstream since the override was approved ({entry['approved']}); re-check it"
            )
        declared[rule] = entry
    return declared, warnings


def read_skill(path: Path) -> dict[str, str]:
    """Return the `name` and `description` fields of a SKILL.md front matter block."""
    fields: dict[str, str] = {}
    text = path.read_text(encoding="utf-8")
    if text.startswith("---"):
        front = text.split("---", 2)[1]
        for line in front.splitlines():
            key, separator, value = line.partition(":")
            if separator and key.strip() in {"name", "description"}:
                fields[key.strip()] = value.strip()
    return fields


def _hook_lines(path: Path, root: Path) -> list[str]:
    """Describe each hook of a Kiro hook file without copying its absolute-path command."""
    data = _read_json(path)
    lines = []
    for hook in data.get("hooks", []):
        name = hook.get("name", "hook")
        trigger = hook.get("trigger", "unknown")
        description = hook.get("description", "")
        lines.append(f"- `{_label(path, root)}` ({trigger}): {name}. {description}".rstrip())
    return lines


def inventory(root: Path, target: dict) -> str:
    """Return the Freebuff workflow inventory the target asks for, from the paths in `rules.json`."""
    options = target.get("inventory", {})
    parts = [
        "\n---\n\n# Workflow inventory for Freebuff\n\n",
        "Freebuff has no project hooks and does not discover a workflow on its own: this section is generated\n",
        f"from the paths `{CONFIG}` names.\n",
    ]
    if "skills" in options:
        directory = root / options["skills"]
        where = options["skills"]
        parts.append(
            f"\n## Skills\n\nFreebuff loads these from `{where}`; do not copy them somewhere else.\n"
            "Load one when the task matches its description.\n\n"
        )
        for path in sorted(directory.glob("*/SKILL.md")):
            fields = read_skill(path)
            name = fields.get("name", path.parent.name)
            parts.append(f"- `{name}` — {fields.get('description', '')} (`{_label(path, root)}`)\n")
    if "hooks" in options:
        directory = root / options["hooks"]
        parts.append("\n## Post-task hooks\n\n")
        for path in sorted(directory.glob("*.json")):
            parts.extend(f"{line}\n" for line in _hook_lines(path, root))
    return "".join(parts)


def render_body(root: Path, config: dict, manifest: dict) -> tuple[str, list[str]]:
    """Return the shared rule body and its warnings."""
    params = resolve_params(config, manifest)
    core = core_rules(root, manifest)
    declared, warnings = overrides(root, config, manifest, core)
    stack = stack_text(root, config)
    parts = [HEADER.format(upstream=config["upstream"], ref=config["ref"], stack=config["stack"])]
    for rule, (label, text) in core.items():
        if rule in declared:
            entry = declared[rule]
            parts.append(
                f"\n---\n<!-- from {label}; overridden, approved at {entry['approved']} -->\n\n"
                f"{entry['text'].strip()}\n\n"
                f"<!-- overridden: {rule} by {entry['by']} ({entry['approved']}) -->\n"
            )
        else:
            parts.append(f"\n---\n<!-- from {label} -->\n\n{_substitute(text, params)}\n")
    parts.append(
        f"\n---\n<!-- from {_label(root / STACK_PATH, root)} ({config['stack']}) -->\n\n{_substitute(stack, params)}\n"
    )
    for directory in (GROUP_DIR, LOCAL_DIR):
        for path in sorted((root / directory).glob("*.md")):
            parts.append(f"\n---\n<!-- from {_label(path, root)} -->\n\n{path.read_text(encoding='utf-8').strip()}\n")
    return "".join(parts), warnings


def render_targets(root: Path = ROOT) -> tuple[dict[Path, str], list[str]]:
    """Return the expected content of every generated file, and the warnings raised on the way."""
    config = load_config(root)
    manifest = load_upstream(root)
    body, warnings = render_body(root, config, manifest)
    outputs: dict[Path, str] = {}
    for target in targets(config):
        variant = target.get("variant", "rules")
        if variant == "freebuff":
            content = body + inventory(root, target)
        elif variant == "rules":
            content = body
        else:
            raise RulesError(f"unknown target variant '{variant}' in {CONFIG}")
        limit = target.get("limit")
        if limit is not None and len(content) > limit:
            raise RulesError(f"{target['path']} is {len(content)} characters; limit is {limit}")
        outputs[root / target["path"]] = content
    return outputs, warnings


def vendored_problems(root: Path, manifest: dict) -> list[str]:
    """Return every vendored file that is missing, untracked or no longer the one that was pinned."""
    problems = []
    files = manifest.get("files", {})
    for relative, expected in files.items():
        path = root / relative
        if not path.is_file():
            problems.append(f"vendored rule file is missing: {relative}")
        elif _sha256(path) != expected:
            problems.append(f"vendored core edited by hand: {Path(relative).name}")
    for name in manifest.get("core", []):
        if f"{CORE_DIR}/{name}" not in files:
            problems.append(f"vendored rule file is not tracked: {CORE_DIR}/{name}")
    return problems


def check(root: Path = ROOT) -> tuple[list[str], list[str]]:
    """Return (problems, warnings) for the copy at `root`: the gate a repository runs in CI."""
    try:
        manifest = load_upstream(root)
        outputs, warnings = render_targets(root)
    except RulesError as error:
        return [str(error)], []
    problems = vendored_problems(root, manifest)
    if not manifest.get("profile"):
        warnings.append(f"warning: {STACK_PATH} is hand-written; propose it upstream as a profile")
    for path, content in outputs.items():
        label = _label(path, root)
        if not path.is_file():
            problems.append(f"{label} is missing; run: python scripts/rules.py render")
        elif path.read_text(encoding="utf-8") != content:
            problems.append(f"{label} is out of date with its sources; run: python scripts/rules.py render")
    return problems, warnings


@contextlib.contextmanager
def upstream_tree(root: Path, upstream: str, ref: str) -> Iterator[Path]:
    """Yield the upstream tree at `ref`: a local directory, or a shallow clone of a git URL."""
    if "://" not in upstream and not upstream.startswith("git@"):
        candidate = Path(upstream)
        source = candidate if candidate.is_absolute() else root / candidate
        if not source.is_dir():
            raise RulesError(f"the upstream is not a directory: {upstream}")
        version = f"v{_read_json(source / 'manifest.json').get('version', '')}"
        if version != ref:
            raise RulesError(f"{upstream} carries {version}, not {ref}: a copy vendors the tag it names")
        yield source
        return
    git = shutil.which("git")
    if git is None:
        raise RulesError("git is not installed, so the upstream cannot be fetched")
    with tempfile.TemporaryDirectory(prefix="rules-sync-") as workspace:
        target = Path(workspace) / "upstream"
        environment = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        completed = subprocess.run(  # noqa: S603 - fixed argv, no shell, resolved executable
            [git, "clone", "--depth", "1", "--branch", ref, "--quiet", upstream, str(target)],
            capture_output=True,
            text=True,
            env=environment,
            check=False,
        )
        if completed.returncode != 0:
            detail = completed.stderr.strip().splitlines()
            raise RulesError(f"cannot fetch {upstream} at {ref}: {detail[-1] if detail else 'git failed'}")
        yield target


def sync(root: Path = ROOT, ref: str | None = None) -> list[str]:
    """Vendor the upstream at `ref` into `.rules/`, record it, and rewrite every target."""
    config = load_config(root)
    ref = ref or config["ref"]
    if not ref.startswith("v"):
        raise RulesError(f"a pinned ref is a tag, like v0.1.0; got '{ref}'")
    with upstream_tree(root, config["upstream"], ref) as source:
        manifest = _read_json(source / "manifest.json")
        if f"v{manifest.get('version', '')}" != ref:
            raise RulesError(f"{ref} carries version {manifest.get('version')}")
        if _version(GENERATOR_VERSION) < _version(manifest.get("generator", "0")):
            raise RulesError(f"{ref} needs generator {manifest['generator']}; this copy has {GENERATOR_VERSION}")
        core_dir = root / CORE_DIR
        core_dir.mkdir(parents=True, exist_ok=True)
        for stale in core_dir.glob("*.md"):
            stale.unlink()
        files: dict[str, str] = {}
        for name in manifest.get("core", []):
            source_file = source / "core" / name
            if not source_file.is_file():
                raise RulesError(f"the upstream manifest lists a missing file: core/{name}")
            destination = core_dir / name
            shutil.copyfile(source_file, destination)
            files[_label(destination, root)] = _sha256(destination)
        stack = config["stack"]
        stack_path = root / STACK_PATH
        profile = None
        previous = _read_json(root / MANIFEST_PATH) if (root / MANIFEST_PATH).is_file() else {}
        if stack in manifest.get("profiles", []):
            source_file = source / "profiles" / f"{stack}.md"
            if not source_file.is_file():
                raise RulesError(f"the upstream lists the profile {stack} but ships no file for it")
            stack_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source_file, stack_path)
            files[_label(stack_path, root)] = _sha256(stack_path)
            profile = f"profiles/{stack}.md"
        elif stack_path.is_file() and previous.get("profile"):
            # The old profile described a different stack; a hand-written one is the group's own file.
            stack_path.unlink()
        vendored = {
            "url": config["upstream"],
            "ref": ref,
            "version": manifest.get("version"),
            "generator": manifest.get("generator", GENERATOR_VERSION),
            "core": manifest.get("core", []),
            "profile": profile,
            "files": files,
            "overridable": manifest.get("overridable", []),
            "params": manifest.get("params", {}),
        }
        (root / MANIFEST_PATH).write_text(json.dumps(vendored, indent=2) + "\n", encoding="utf-8")
        config["ref"] = ref
        (root / CONFIG).write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
        warnings: list[str] = []
        if stack_path.is_file():
            outputs, warnings = render_targets(root)
            _write(root, outputs)
    summary = [f"vendored {len(files)} file(s) at {ref}"]
    if profile is None:
        summary.append(f"warning: no stack profile for '{stack}' upstream: write {STACK_PATH} with your gate commands")
    return summary + warnings


def _write(root: Path, outputs: dict[Path, str]) -> None:
    """Write every generated file, creating its directory."""
    for path, content in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        print(f"Wrote {_label(path, root)} ({len(content.encode('utf-8'))} bytes)")


def main(argv: list[str] | None = None, root: Path = ROOT) -> int:
    """Run one command, printing every problem and exiting 1 when there is one."""
    argv = list(sys.argv[1:] if argv is None else argv)
    command = argv[0] if argv else "render"
    try:
        if command == "check":
            problems, warnings = check(root)
            for warning in warnings:
                print(warning)
            for problem in problems:
                print(f"FAIL {problem}")
            if problems:
                print(f"{len(problems)} problem(s)")
                return 1
            print("OK")
            return 0
        if command == "sync":
            for line in sync(root, argv[1] if len(argv) > 1 else None):
                print(line)
            print("OK")
            return 0
        if command == "render":
            outputs, warnings = render_targets(root)
            _write(root, outputs)
            for warning in warnings:
                print(warning)
            print("OK")
            return 0
    except RulesError as error:
        print(f"FAIL {error}")
        print("1 problem(s)")
        return 1
    print(USAGE)
    return 2


if __name__ == "__main__":
    sys.exit(main())
