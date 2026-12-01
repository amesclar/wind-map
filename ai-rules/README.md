# ai-rules

The shared repository rules for our AI coding agents, in one place and copied into each repository that
wants them.

Three quarters of a project's agent rules are the same everywhere: a ticket precedes the change, tests
ship with it, the gates run and must pass, documentation moves with the code, a release is tagged and
recorded, findings are fixed rather than suppressed. Those statements do not depend on the language. The
other quarter does: which command runs, which coverage file, whether there is an image to scan.

So the rules are split in two, and this repository holds the first part:

| Layer | Lives | Holds | Changed by |
| :--- | :--- | :--- | :--- |
| **core** | `core/NN-<topic>.md` | the stack-blind policy, with `{placeholders}` for every repository-specific value | this repository, two approvals from different groups |
| **profiles** | `profiles/<stack>.md` | the commands that satisfy the gates for one stack | this repository, one approval |
| **group** | the copy's `.rules/group/*.md` | rules one development group adds | that group |
| **local** | the copy's `.rules/local/*.md` | rules only that repository needs | that repository |

A repository **copies** this repository at a tag, **pins** that tag in `rules.json`, **extends** it with
its own group and local layers, and **overrides** a rule only where this repository says it may.

## What is here

```text
ai-rules/
├── core/                          one file per rule group, each carrying <!-- rule: <stable-id> -->
│   ├── 01-git.md                  tickets, branches, estimates, epics, dependency links
│   ├── 02-tests.md                tests, gates, coverage ratchet, generated files
│   ├── 03-docs.md                 documentation moves with the change
│   ├── 04-review.md               the release review: cadence, checklist, the one line
│   └── 05-release.md              one version source, notes, tags, dependency updates
├── profiles/
│   ├── python-fastapi.md          Python service: ruff, pytest, pip-compile, Trivy
│   ├── node-react.md              React front end: eslint, tsc, vitest, npm audit
│   ├── python-react.md            both in one repository
│   └── generic.md                 no toolchain named: the four gates, written by the group
├── manifest.json                  version, profiles, overridable rule ids, parameter schema and floors
├── CODEOWNERS                     one maintainer per group; two groups for core/ and manifest.json
├── .github/workflows/
│   ├── rules-check.yml            the reusable check a copy runs as "rules check"
│   └── rules-update.yml           the reusable job that opens "rules: update to vX.Y.Z"
└── ONBOARDING.md                  step by step, plus what the first onboarding got stuck on
```

## Copying it into a repository

1. Copy `scripts/rules.py` from a repository that already has it, or from this repository's consumer
   guide (`ONBOARDING.md`). The generator is stdlib-only, so it needs no dependency and no install.
2. Write `rules.json` at the repository root. The whole state of the copy is this file:

   ```json
   {
     "upstream": "https://github.com/amesclar/ai-rules",
     "ref": "v0.1.0",
     "stack": "python-fastapi",
     "params": {
       "project_key": "WIND",
       "tracker": "Jira",
       "trunk": "develop",
       "release_branch": "master",
       "required_checks": "Backend and Frontend"
     },
     "targets": [
       { "path": "AGENTS.md", "variant": "rules" },
       { "path": ".github/copilot-instructions.md", "variant": "rules" }
     ],
     "overrides": []
   }
   ```

   `targets` lists the files your agent tools read; add a line when you adopt another tool. `variant`
   is `rules` for the shared body and `freebuff` for the Freebuff copy, which can append a skill and hook
   inventory (`{"skills": ".agents/skills", "hooks": ".kiro/hooks"}`) and carries a `limit`.
3. `python scripts/rules.py sync` — vendors `core/` and your profile into `.rules/`, writes
   `.rules/upstream.json` (the manifest at the tag, with the sha256 of every vendored file) and renders
   every target.
4. `python scripts/rules.py check` — must exit 0. Wire it into CI by calling the reusable workflow:

   ```yaml
   # .github/workflows/rules.yml
   name: Rules
   on: [pull_request, push]
   jobs:
     check:
       uses: amesclar/ai-rules/.github/workflows/rules-check.yml@v0.1.0
   ```

5. Make `rules check` a required check on `develop` and `master`. That is the enforcement: the copy is
   yours, its CI runs the check, and nothing is pushed into your repository from outside.

Then add rules in `.rules/group/*.md` (your group) or `.rules/local/*.md` (this repository) and run
`render`. Both are appended after the core and the profile, in file-name order.

## Parameters and floors

`rules.json` fills the placeholders the core carries. `manifest.json` declares each one with its type, its
default and — for the numbers — a floor:

```json
"backend_coverage": { "type": "integer", "min": 80, "default": 85 }
```

`check` rejects a value below the floor, so a repository can raise its own gate and cannot lower it. That
is the deliberate asymmetry: strengthening needs no permission, weakening needs an upstream change.

## Overriding a rule

Only a rule whose id is in `manifest.json`'s `overridable` list can be replaced, and the list is read
from `.rules/upstream.json` — the manifest **at the pinned tag** — so a copy cannot grant itself a
permission the version it vendored did not ship. Policy that protects the project is not overridable:
`git` (tickets, branches, merges) never is, and neither is a parameter floor.

```json
"overrides": [
  {
    "rule": "tests",
    "text": "# Test rules\n\n- Every endpoint has a contract test.\n- Unit coverage stays above 90%.",
    "by": ".rules/group/api.md",
    "approved": "https://github.com/amesclar/ai-rules/issues/12",
    "base_sha": "<sha256 of .rules/core/02-tests.md when this was approved>"
  }
]
```

- `text` replaces the whole rule body, so write it complete, not as a patch.
- `approved` is the link that authorised it; `check` fails without one.
- `by` names the file the group discussed it in, and the rendered file keeps the provenance in the rule
  body the agents read: `<!-- overridden: tests by .rules/group/api.md (https://…/issues/12) -->`.
- `base_sha` is the hash of the core file when it was approved. When the upstream changes that rule, the
  next `sync` prints `warning: tests changed upstream since the override was approved (…); re-check it`
  and the reviewer re-confirms or drops the override. That is the conflict path: a review, not a merge
  conflict.

## A stack with no profile

A repository names one stack in `rules.json`. If there is no profile for it upstream, `check` fails with
`no stack profile for '<stack>': the gates are undefined`, because a repository whose gates are unknown
is not finished. Write `.rules/stack.md` yourself with the commands under `## Gates`, keep it in your
copy, and propose it here — a profile is an extension, not an override: it adds mechanism where the
policy said "your gates".

## Versioning and permissions

- `manifest.json` holds the version; a release is a tag `vX.Y.Z` on a commit where `check` passes here.
- Any maintainer may propose a rule; `core/` and `manifest.json` need **two approvals from different
  groups** (`CODEOWNERS` plus branch protection), and tags are protected.
- A copy upgrades by pinning the new tag (`sync vX.Y.Z`), which arrives as a pull request with the rule
  diff and the regenerated files. Nothing upgrades in place, and a hand-edited vendored file fails the
  check instead of forking the rules silently.

The honest limit: each group owns its copy, so a group that deletes the check has removed the guarantee.
Distributed ownership means the guarantee is that repository's own branch protection. The one lever above
it is an organisation ruleset requiring the `rules check` workflow on every participating repository —
opt-in at the organisation level and invisible to the copy.

## Changing these rules

1. A ticket, a branch, a pull request — the same discipline these rules describe.
2. Edit `core/` or a profile, bump the relevant part of `manifest.json` when a parameter or a profile
   changes, and run `python scripts/rules.py check` in a consumer pinned to this branch to prove the
   change renders.
3. Two approvals from different groups, then a tag. A copy picks it up on its own schedule, never before.
