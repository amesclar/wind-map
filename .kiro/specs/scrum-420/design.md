# SCRUM-420 — Transporting the steering rules to other repositories and development groups

Assessment and design. No rule changes and no production code: the deliverable is this document plus the
follow-up tickets it names (SCRUM-421 to SCRUM-424). A group outside this repository should be able to
follow it without the conversation that produced it.

## 1. The question and the constraints

Two questions:

1. What is required to transport the steering rules to other repositories, or to a group of repositories
   owned by several development groups, and what is the best way to do it?
2. If the answer is copied files, how are they kept in sync, and how may each group extend them and
   overwrite with permission?

The answers given on 2026-12-01 fix the design space:

| Constraint | Value | Consequence |
| --- | --- | --- |
| Repositories | fewer than six | a shared upstream plus copies is affordable; no service is justified |
| GitHub organizations | one | one upstream repository, one CODEOWNERS, one set of tag rules |
| Ownership | each group owns its copy | no central checkout, no dependency the group cannot read or edit |
| Tech stacks | may differ between groups | toolchain commands cannot live in the universal rules |
| Agent tools | one or more, not yet known | the generated target list is per-repository configuration |
| Transport | git only | no private index; a tag is the version boundary |

## 2. What actually has to travel

The rules are not one blob. Classifying them is the first step, because only one class travels unchanged.

### 2.1 The taxonomy

56 rule statements were classified across the five steering files. The counts below are per file and per
section, with the lines they live on today.

| File | Section | Statements | Class | Evidence |
| --- | --- | --- | --- | --- |
| `commit-rules.md` | ticket key in branch, commit and PR names | 3 | universal, key parameterized | lines 2-5 |
| | ticket first; "create ticket" means plan, then wait | 2 | universal | 9-12 |
| | branch per change, no direct commits, delete merged, stacked PR, never delete long-lived | 5 | universal, branch names parameterized | 13-27 |
| | Done when the required checks pass; merge hash comment | 2 | universal policy, tracker and check names parameterized | 29-37 |
| | estimate scale, field, rationale line | 3 | universal, field id parameterized | 39-45 |
| | epic when a ticket is split | 1 | universal | 47-55 |
| | Jira writes as the agent account through `jira_agent.py` | 1 | repository-local | 57-66 |
| `documentation.md` | docs updated with the code; requirements are live | 2 | universal | 3-6 |
| | requirements file format and the exact section list | 1 | repository-local | 5 |
| | README as front page, `docs/` split, index, links | 1 | repository-local | 7 |
| `quality-gates.md` | tests with every functional change | 1 | universal | 3 |
| | frameworks, test locations, mocking | 1 | stack profile | 5-22 |
| | completion gate: tests plus exit 0 | 1 | universal | 26-27 |
| | run the same checks CI runs before pushing | 1 | universal policy, commands in the profile | 29-39 |
| | branch protection and no admin bypass | 1 | universal policy, check names parameterized | 40-41 |
| | fix findings, never blanket-suppress | 1 | universal | 42-43 |
| | coverage thresholds ratchet, with the current numbers | 2 | universal rule, numbers are bounded parameters | 44-46 |
| | Trivy gate on the image | 1 | stack profile | 47 |
| | pinned Python dependencies via `pip-compile` | 1 | stack profile | 49-54 |
| | one source, generated files, a test that fails on drift | 2 | universal pattern, paths repository-local | 56-61 |
| | skills are tool-neutral how-to | 1 | universal | 62 |
| | Freebuff character budget and workflow inventory | 1 | repository-local | 65 |
| | Playwright end-to-end suite | 1 | stack profile | 66-76 |
| `release-review.md` | the review is not a gate; it produces tickets | 1 | universal | 1-4 |
| | cadence: every minor, plus dependency, auth and CSP patches | 2 | universal policy, release scheme parameterized | 9-15 |
| | documentation checklist | 1 | universal principle, file list repository-local | 19-23 |
| | dependency checklist and the queue read | 1 | universal principle, commands in the profile | 24-27 |
| | maintainability on five axes | 1 | universal, the 400-line mark is a parameter | 28-33 |
| | security and configuration checklist | 1 | universal principle, specifics repository-local | 34-38 |
| | review line in the release notes | 1 | universal | 42-50 |
| `release-versioning.md` | `VERSION` is the single semver source | 1 | universal pattern, file name parameterized | 5 |
| | `package.json` kept in sync | 1 | stack profile | 6-10 |
| | build hash in the badge and `/api/health` | 1 | repository-local | 11 |
| | release notes per release, with the review line | 2 | universal, path parameterized | 12 |
| | rebuild the container on a bump or release | 1 | repository-local | 13 |
| | never hardcode the version | 1 | universal | 14 |
| | tag from the release branch with the notes | 1 | universal, branch name parameterized | 15 |
| | Dependabot weekly, grouped, rides the next release; security fixes cherry-picked | 2 | universal policy, config repository-local | 20-25 |
| | the pins cannot drift (requirements sync test) | 1 | stack profile | 26 |
| | Google Cloud deploys are deliberate and master-only | 1 | repository-local | 28-35 |

Totals: **43 universal (77%), 6 stack profile (11%), 7 repository-local (13%)**.

Four more assets sit outside the steering files and classify the same way:

- `.agents/skills/*/SKILL.md` (4) — universal *shape* (a skill says how, the rules say what), repository-local
  content (the exact commands, paths and container names belong to the profile or the local layer).
- `.kiro/hooks/rebuild-wind-map.json` — repository-local, one hook for one container.
- `scripts/sync-ai-rules.py` — the seed of the shared generator: universal tooling, currently hardcoded to
  this repository's sources, targets and limit.
- `backend/tests/test_ai_rules_sync.py`, `test_docs.py`, `test_version.py`, `test_requirements_sync.py` —
  repository-local enforcement of parameterized values. Each becomes either a generator check or stays a
  local test.

### 2.2 What that means

Roughly three quarters of the rules travel unchanged. The other quarter is the reason a bulk copy fails:
copying today's files copies `SCRUM`, `fail_under = 97`, `develop`/`master`, port 5005, CARTO, Cloud Run,
Python 3.14 and this repository's documentation section list into someone else's project, where they are
either wrong or silently ignored.

So the transport needs four things, and only four:

1. a **core** of the 43 universal statements, stack-neutral, with placeholders for the parameterized values;
2. **profiles** that supply the toolchain statements (commands, thresholds, image scan) for one stack;
3. a **local layer** for the statements that are genuinely this repository's (`jira_agent.py`, port 5005,
   CARTO, the doc section list, the Freebuff budget);
4. a **generator** that renders the three layers into the files each agent tool reads, and a **check** that
   fails when they disagree.

## 3. Transport options

| Option | Update path | Conflicts | Override with permission | Auditability | Verdict |
| --- | --- | --- | --- | --- | --- |
| Copy once from a template repository | none | none | none | none after day one | drifts at the first upstream change; rejected |
| `git subtree` | `subtree pull` | every local edit is a merge conflict | no notion of permission | the merge history | workable but hostile to extension; rejected |
| `copier`-style templating | `copier update` | three-way merge per file | file-level skip rules only, all-or-nothing | answers file plus template version | good for scaffolding, but the answers file duplicates the manifest and per-rule overrides become file surgery; not chosen |
| `git submodule` | pointer bump | none, and none possible | none | submodule commit | agents and CI read plain files and often do not check submodules out; also a central checkout, which contradicts group ownership; rejected |
| Private package index | `pip`/`npm` version bump | none | code-level only | lockfile | excluded by the "git only" answer |
| **Vendored core + manifest + generator** | pin a new upstream tag, run `rules sync` | none: the update is a reviewable diff | rule-level, data rather than conflict | manifest records ref, hashes, overrides and approvals | **chosen** |
| A reusable workflow only | n/a | n/a | n/a | CI runs | enforcement, not transport; part of the chosen design |
| Organization custom instructions (GitHub, GA 2026-04-02) | n/a | n/a | org-level only | org settings | reaches GitHub.com sessions and code review, not local agents; complements the files, cannot replace them |
| Organization `.github` repository | n/a | n/a | n/a | n/a | propagates community health files, not `AGENTS.md` or `.kiro/steering`; not a transport |

The chosen model keeps plain files in the tree, which is the only thing every tool under consideration
actually reads, and turns the two hard problems — updates and overrides — into data the group reviews:
a pinned tag and a list of declared overrides.

## 4. The model

### 4.1 Upstream: one repository per organization

```text
ai-rules/
  core/01-git.md            one file per topic, every file carrying <!-- rule: <stable-id> -->
  core/02-tests.md
  core/03-docs.md
  core/04-review.md
  core/05-release.md
  profiles/python-fastapi.md
  profiles/node-react.md
  profiles/generic.md
  manifest.json             overridable ids, parameter schema with floors, generator range
  README.md                 copy, pin, extend, override, propose a rule
```

Shared maintenance, not authority: one maintainer per participating group in `CODEOWNERS`, two approvals
from different groups for `core/` and `manifest.json`, protected tags.

### 4.2 A consumer: a copy the group owns

```text
.rules/core/*.md        vendored from the pinned tag, byte-identical, never edited
.rules/stack.md         the profile for the stack this repository selected
.rules/group/*.md       the group's own rules, appended after the core
.rules/local/*.md       rules only this repository needs
.rules/upstream.json    the vendored upstream manifest: what may be overridden, and the floors
rules.json              upstream URL, ref, stack, params, targets, overrides
scripts/rules.py        the generator, stdlib only, copied once and upgraded deliberately
```

`rules.json` is the whole state of the copy:

```json
{
  "upstream": "https://github.com/acme/ai-rules",
  "ref": "v0.1.0",
  "stack": "python-fastapi",
  "params": {"project_key": "WIND", "trunk": "develop", "release": "master"},
  "targets": ["AGENTS.md", "GEMINI.md", ".github/copilot-instructions.md", ".freebuff/rules.md"],
  "overrides": [
    {
      "rule": "tests",
      "text": "# Test rules\n\n- Every endpoint has a contract test.\n- Unit coverage stays above 90%.",
      "by": ".rules/group/api.md",
      "approved": "https://github.com/acme/ai-rules/issues/12",
      "base_sha": "1f0c9a2b"
    }
  ]
}
```

### 4.3 Rules, IDs and overrides

- Every core file declares its id in `<!-- rule: tests -->`. The id is the addressing unit, not the file:
  files may be renamed, ids may not.
- An override replaces the whole rule body that carries the id, and the rendered file keeps the provenance:
  `<!-- overridden: tests by .rules/group/api.md (https://…/issues/12) -->`. The next person sees what was
  replaced and who approved it, in the file the agent reads.
- `overridable` is read from `.rules/upstream.json` — the manifest **at the pinned tag** — never from the
  consumer's own `rules.json`. A group cannot grant itself a permission the upstream version did not ship.
- `base_sha` is the hash of the core file when the override was approved. On a later `sync`, a mismatch
  prints `warning: <rule> changed upstream since the override was approved (…); re-check it`. That is the
  conflict path: not a merge conflict, a review that names itself.
- Thresholds are parameters with floors in the upstream manifest (`{"type": "integer", "min": 80}`). The
  check rejects a value below the floor, so a group can raise its own coverage gate and cannot lower it —
  strengthening is allowed, weakening is not.

### 4.4 Tech stack: how it affects the rules

This was the open question, and it splits in two:

- **Policy** does not change with the stack: tests ship with the change, the gates run and must exit zero,
  docs move with the code, the review happens on a cadence, findings are fixed rather than suppressed,
  branches are deleted after merge, the release is tagged and recorded. Those 43 statements are stack-blind.
- **Mechanism** does: which command runs, which framework holds the test, which file pins the dependency,
  whether there is an image to scan. That is the profile, and it is the only place a stack is named.

A repository names one stack in `rules.json`. If the upstream has no profile for it, `check` fails with
`no stack profile for 'ruby': the gates are undefined`, and the group writes `.rules/stack.md` declaring its
gate commands, then proposes it upstream. That is the extension path for a different toolchain — extension,
not override, because it adds mechanism where the policy said "your gates".

The rule that makes this safe is one line of policy: *a repository is complete only when its declared gates
run in CI and exit zero.* A profile that names no gates cannot satisfy it, and there is no profile that can
excuse it.

### 4.5 Update flow

1. Upstream changes a rule, a profile or the manifest; two groups approve; a tag `vX.Y.Z` is cut.
2. The scheduled workflow in each consumer opens `rules: update to vX.Y.Z`, or a maintainer runs
   `python scripts/rules.py sync vX.Y.Z` and opens the same PR by hand.
3. The PR diff is the rule diff: vendored core, one line in `rules.json`, regenerated targets.
4. If an override is shadowed, the check prints the warning and the reviewer re-confirms or drops it.
5. The group's own review approves; branch protection requires `rules check`.
6. Nothing is pushed into a group's repository from outside; the copy is pulled.

### 4.6 Permissions

| Action | Who | Enforced by |
| --- | --- | --- |
| Change a core rule or the manifest | any maintainer, two approvals from different groups | `CODEOWNERS` plus branch protection on `ai-rules` |
| Cut a tag | release manager rotation | protected tag rules |
| Add a group rule | that group | its own review |
| Override an `overridable` rule | that group, with an approval link | `check` fails without `approved` |
| Override anything else | nobody | `check` reads `overridable` from the vendored manifest |
| Lower a threshold below the floor | nobody | `min` in the vendored parameter schema |
| Edit vendored core or generated files | nobody | sha256 per vendored file, regeneration on check |
| Bump the pinned ref | the group | the update PR |
| Enforce the check on every repository | organization owner | one organization ruleset, if the groups want it |

The honest limit: each group owns its copy, so a group can delete the check. Distributed ownership means
the guarantee is the group's own branch protection, not a central server. The one central control worth
having is an organization ruleset requiring the `rules check` workflow on all participating repositories —
opt-in at the organization level, invisible to the copy.

## 5. What wind-map does with this

wind-map is one of the groups, and keeps its copy:

| Today | After |
| --- | --- |
| `.kiro/steering/*.md` (5 files, mixed classes) | `.rules/core/*.md` vendored at `v0.1.0`, the wind-map statements moved to `.rules/local/*.md`, `SCRUM` and the numbers into `params` |
| `scripts/sync-ai-rules.py` with hardcoded sources, targets and limit | `scripts/rules.py` with `sync`/`render`/`check`, targets and params from `rules.json` |
| `test_ai_rules_sync.py` | the same test, calling the generator's `check`, plus cases for a vendored-core edit, an unapproved override and an unknown stack |
| `AGENTS.md`, `GEMINI.md`, `.config/antigravity/instructions.md`, `.freebuff/rules.md` | unchanged files, regenerated with provenance headers |

Nothing in the rendered rules changes meaning; that is the acceptance criterion of SCRUM-423.

## 6. Dry run

The recommendation was exercised against a throwaway upstream and consumer in `/tmp` (a ~150-line
prototype, stdlib only, never committed): upstream `v1.0.0`, then `v1.1.0` with a changed rule and a new
one; one consumer with a group layer and one approved override.

```text
=== 1. fresh copy pinned to v1.0.0
vendored 2 core files and profile profiles/python.md at v1.0.0
AGENTS.md regenerated
OK
exit=0
--- rendered AGENTS.md
<!-- GENERATED by rules.py. Do not edit by hand. -->

<!-- upstream v1.0.0, stack python -->

# Commit rules <!-- rule: commit -->

- Every change has a ticket (WIND-nnn), opened before the branch.
- Branch as feature/WIND-nnn-<slug>.

# Test rules <!-- rule: tests -->

- Every functional change ships its tests.
- A task is done only when the gates exit 0.

# Python profile

Gates: `ruff check .` and `pytest --cov`.

=== 2. the group adds its own rule (.rules/group/observability.md)
AGENTS.md regenerated
OK
exit=0
--- group rule in the rendered file
<!-- group rule: observability.md -->
# Group rules: observability

- New services ship a dashboard and three alerts.

=== 3. the group overrides the overridable tests rule
AGENTS.md regenerated
OK
exit=0
--- the override and its provenance
- Unit coverage stays above 90%; exceptions are reviewed by the group.

<!-- overridden: tests by .rules/group/observability.md (https://github.com/acme/ai-rules/issues/12) -->

=== 4. upstream releases v1.1.0 and the group pins it
vendored 2 core files and profile profiles/python.md at v1.1.0
AGENTS.md regenerated
warning: tests changed upstream since the override was approved (https://github.com/acme/ai-rules/issues/12); re-check it
OK
exit=0
--- the new upstream line arrived
11:- Delete the branch once merged.

=== 5a. someone hand-edits a generated file
FAIL AGENTS.md is out of date with its sources
1 problem(s)
exit=1

=== 5b. someone hand-edits the vendored core to weaken it
FAIL vendored core edited by hand: tests.md
FAIL AGENTS.md is out of date with its sources
2 problem(s)
exit=1

=== 6. an override is declared for a rule upstream did not open
FAIL rule is not overridable upstream: commit
1 problem(s)
exit=1

=== 7. the group switches to a stack with no upstream profile
vendored 2 core files and profile (none) at v1.1.0
FAIL no stack profile for 'ruby': the gates are undefined
1 problem(s)
exit=1
```

All seven behaviours the design promises were observed: extension appends, an allowed override renders with
its provenance, an upstream bump lands as a reviewable diff, a shadowed override warns, and the three
unauthorized states fail. The prototype also surfaced two requirements the real generator must meet, both
recorded in SCRUM-423: `stack` is mandatory (a missing key must fail with a message, not a traceback), and
`rules.json` needs a schema check before the first `sync` of a new copy.

## 7. Limits and risks

- **Distributed enforcement is only as strong as each repository's branch protection.** A group that removes
  the check has removed the guarantee; the organization ruleset in §4.6 is the only lever above the copy.
- **Six vendored copies of ~200 lines** duplicate text on purpose, so no agent needs a checkout it cannot
  read. Upstream remains the single source; a local edit to `.rules/core` fails the check instead of
  forking silently.
- **The generator is code inside every copy.** It must stay stdlib-only and small, or upgrading it becomes
  the maintenance problem the rules were meant to solve.
- **Overrides can accumulate.** They are visible in `rules.json` and in every rendered file, and a shadowed
  one warns on each update; a quarterly read of the override list belongs in the release review.
- **Agent tools keep moving** (organization custom instructions arrived in 2026). The target list is
  configuration precisely so a new file costs one line, not a release.

## 8. Follow-ups

Parented under SCRUM-421:

| Ticket | Work | Points |
| --- | --- | --- |
| SCRUM-422 | Publish the shared upstream repository: core, profiles, manifest, permissions, tag `v0.1.0` | 5 |
| SCRUM-423 | Adopt the manifest generator in wind-map and migrate the rules without changing their meaning | 5 |
| SCRUM-424 | Onboard the first external group and write the guide from the friction | 3 |

SCRUM-422 blocks SCRUM-423, which blocks SCRUM-424.
