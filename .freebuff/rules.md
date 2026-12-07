<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: the .rules/ layers (core at https://github.com/amesclar/ai-rules v0.2.8, stack python-react, then group and local).
     Change a rule there, then run: python scripts/rules.py render -->

# Project rules for AI coding tools

You must follow every rule below for every task, without waiting to be asked. Every agent tool this
repository supports reads the same generated body.

---
<!-- from .rules/core/01-git.md -->

<!-- rule: git -->
# Git, tickets and branches

Stack-blind: these hold whatever the language, the framework or the tracker. A repository fills the
placeholders from `rules.json`; it does not rewrite them.

- **A ticket first.** Every change — code, documentation, configuration and these rule files — has a
  ticket in Jira. If it has none, create one with a story point estimate before you create the branch.
- **"Create ticket to …" means plan, not do.** Create it with a thorough plan — scope, steps, decisions
  needed, tests, acceptance criteria and an estimate — and put the same plan in your reply. Creating the
  ticket, its links and its child tickets is allowed; questions about unclear scope go in the reply.
- **Then wait for direction.** Do not implement, branch or change files for that ticket until the user
  explicitly says to proceed (for example "implement SCRUM-123" or "go ahead").
- **Name the owning repository in the tracker's system field.** A ticket carries the repository its change
  lands in, in the field the tracker keeps for it (`System` in Jira), using a value the field already
  offers. Read its options before the write: if the repository has none, stop, name the missing option and
  the repository that needs it, and leave the field unset — a person adds it in the tracker's field
  configuration first. Never invent the option, create it, substitute a near match or reuse a retired one.
- **The value comes from the ticket, not from the checkout:** the owning repository is the one whose code
  the ticket changes, not the one the working copy happens to be.
- **A change that spans repositories gets one ticket per repository,** never one ticket merged in
  several: each carries its own `System` value, its own estimate and its own acceptance criteria, written
  against that repository's copy of the work.
- **One repository keeps one ticket.** The floor is one per repository touched; it is not a reason to
  split single-repository work.
- **The umbrella stays open until every child is Done.** List each child and its estimate on an unpointed
  epic, and close it only after a read of its children shows all of them Done.
- **The ticket appears in the branch, the commit and the pull request.** The project key is
  `SCRUM`.
- **Branch naming:** `feature/SCRUM-123-<description>` or `fix/SCRUM-123-<description>`,
  created from an up-to-date `develop`.
- **Commit messages:** `SCRUM-123: <summary>` — the key, a colon, then what changed.
- **Pull request titles:** `[SCRUM-123] <summary>`.
- **Every change goes on a branch** and is merged through a pull request. Never commit directly to
  `develop` or `master`, not even for a one-line or rules-only change. If you notice uncommitted
  work on either branch, create the branch first and commit there.
- **Nothing is complete until the required checks pass.** Merge only when every check branch protection
  requires is green: Backend, Frontend, Docker image and both CodeQL analyses. Do not use an administrator bypass; if a bypass seems necessary,
  ask.
- **Mark the ticket done when the checks pass,** before the merge. Skip a ticket that is already done,
  and do not mark one done when the pull request only partly delivers it — comment why instead. If a check
  fails afterwards or the pull request is closed unmerged, move the ticket back and say why.
- **Record the merge hash.** Right after the merge, comment on the ticket:
  `Merged PR #<n> into <target> as <short-hash>`, where the hash is the merge commit on the target branch,
  not the branch commit.
- **Delete the branch after its merge,** locally and on the remote, as part of completing the merge. Do
  not wait to be asked. Verify first that it is fully merged (`git merge-base --is-ancestor`, then
  `git branch -d`, never `-D`); if the check fails, report it and ask instead of forcing.
- **Stacked pull requests:** retarget the dependent pull request to `develop` before deleting the branch
  it was based on, or the merge closes it.
- **Never delete** `develop` or `master`.
- **Estimate every ticket** with Fibonacci story points (1, 2, 3, 5, 8, 13) when you create it, and
  estimate a ticket you pick up that has none. Line count is an anchor, not the definition: weigh
  complexity, uncertainty and work that is not code. Split anything above 8 points.
- **Give the estimate a rationale:** one line at the end of the description,
  `Estimate: <n> points. <why>.`
- **Create an epic when a ticket is split** into two or more tickets and no existing epic covers the
  work: unpointed, titled for the outcome, listing every child with its estimate, the scope boundary and
  what is out of scope. Set the parent on every resulting ticket, the spike included; a `Relates` link
  between the pieces does not replace it. A fitting epic wins — use it rather than making another, but do
  not force pieces into an unrelated epic to avoid creating one.
- **Dependencies are links, not prose.** When one ticket cannot start or finish before another, link them:
  `Blocks` when one must be done first (the blocker points at the blocked ticket, which then "is blocked
  by" it), `Relates` for loose or parallel connections. Hierarchy is the parent field, not a link.
- **Check the blockers first.** When you pick up a ticket, read its "is blocked by" links; if a blocker
  is not done, say so before starting and ask how to proceed.
- **Say what you unblocked.** When you finish a ticket, name the tickets it blocked in your summary.

---
<!-- from .rules/core/02-tests.md -->

<!-- rule: tests -->
# Tests and gates

The policy here is stack-blind. Which command runs is the stack profile's business: this file says
"your gates", the profile says which command they are, and a stack is named in one place only.

- **Tests ship with the change.** Create or update unit tests for every functional code change without
  waiting to be asked.
- **A task is complete only when the declared gates run and exit 0.** No gates, no completion: a
  repository whose gate commands are unknown is not finished, whatever the code looks like.
- **Run the same checks CI runs before you push.** The commands come from the stack profile
  (`.rules/stack.md`), not from memory.
- **Branch protection is the enforcement:** `develop` and `master` require the checks to pass,
  and nothing is pushed through them.
- **Fix findings; do not hide them.** Never make a check pass by disabling it, lowering a coverage
  threshold or adding a blanket suppression. A suppression needs a one-line reason next to it, in the
  code or the config.
- **Coverage thresholds ratchet up.** Each coverage gate a profile declares in its `coverage-gates`
  line sits at that gate's measured baseline rounded down, so it fails on a drop instead of tolerating
  one. The threshold is that gate's own parameter in `rules.json` — `backend_coverage` for a declared
  backend gate, `frontend_coverage` for a declared frontend gate — and a copy sets only the gates it
  has: no frontend gate, no `frontend_coverage`, and no sentence here claiming one. Raise a threshold
  with the release in which the baseline rises above it; lower one only with a linked ticket that
  states why, and record the new numbers in that release's notes.
- **One source, generated files.** A value that appears in more than one file is generated from one
  source, and a test fails when a generated file drifts. Do not edit a generated file by hand; change the
  source and regenerate.
- **A how-to is a skill, a what is a rule.** A reusable workflow (a skill, a runbook) explains how to do
  something and stays tool-neutral; a rule says it must be done. Keep the two consistent, and never put
  the same command in both places with different flags.
- **A profile that names no gates cannot satisfy this rule,** and there is no profile that can excuse it.

---
<!-- from .rules/core/03-docs.md -->

<!-- rule: docs -->
# Documentation

- **Documentation moves with the code.** Update the documentation in the same change, before or alongside
  the code, never afterwards.
- **The requirements record is live.** A capability that arrives, changes or leaves gets its requirement
  written down in the project's requirements file, naming the ticket that did it. The section titles are
  fixed by the repository's documentation rule: a new capability joins the matching group rather than
  adding a group.
- **Never complete a change of scope or of a technical dependency without the documentation for it.**
- **The front page stays a front page.** The README says what the project is, shows it, maps its
  architecture and links to the detail; longer material lives in `docs/`, whose index lists every page,
  and every relative link and image path resolves. The repository's documentation rule names the pages
  and the size limit.

---
<!-- from .rules/core/04-review.md -->

<!-- rule: review -->
# Release review

What the periodic deep review is, when it runs and what it must leave behind. It is not a release gate:
CI gates the release, the review produces tickets.

- **Every release is reviewed automatically.** The gates already run the documented tests, the linters,
  the dependency audits and the image scan; the review adds no blocking step to that list.
- **The deep review runs on a cadence:** every minor release, and any patch that touches dependencies,
  authentication or the content security policy. A handful of times a year.
- **Never by version parity.** An even-numbered patch is not structurally different from an odd one, and
  gating on parity would skip exactly the releases that change dependencies.
- **Between releases,** dependency updates and a periodic audit pass cover drift; the deep review is
  about structure, not advisories.
- **Documentation:** the documentation tests are green, the front page is inside its size limit and names
  only files that exist, every documentation page is still true, and nothing points at a file, route or
  setting that has gone.
- **Dependencies:** every audit is clean or every finding has a ticket; the dependency queue has been read
  and anything stale was merged or closed with a reason.
- **Maintainability on five axes.** *Size* — every source file under about 400 lines (list the
  largest); *duplication* — a helper used twice is shared, not copied; *coupling* — a module's imports
  stay inside its layer, and a service does not reach into the web layer; *coverage and tests* — the gates
  are at or above the measured baseline and no test only asserts a mock; *churn* — the files changed most
  often since the last minor are the ones worth splitting next.
- **Security and configuration:** headers on every response, every exception still justified in a
  comment, rate limits on the proxied endpoints, no secret in the repository or in a client bundle, and
  the deployed service still reporting its configured keys.
- **Record the outcome in one line, in the release notes,** and open every ticket it names before the
  release is tagged:

  ```
  Review: YYYY-MM-DD — clean
  Review: YYYY-MM-DD — follow-ups SCRUM-123, SCRUM-124
  ```

  A clean review says so; it never leaves the line out.
- **Read the override list.** Once a quarter, read every override in `rules.json`; an override nobody can
  explain any more is a rule waiting to be written upstream or dropped.

---
<!-- from .rules/core/05-release.md -->

<!-- rule: release -->
# Releases and versions

- **One source for the version.** A `VERSION` file holds plain semver `MAJOR.MINOR.PATCH` with no `v`.
  Nothing else is the version, and it starts at `0.0.0`: it is the version of record, not the version a
  running build reports.
- **A build reports its commit.** The version an app reports is `VERSION` plus `-` plus the short hash
  of the commit it was built from — `0.0.0-<hash>` before the first release, `1.2.3-<hash>` after it.
  The hash is the build's `GIT_SHA` argument when the build sets one, otherwise
  `git rev-parse --short HEAD` from the checkout, and when there is neither the reported version is
  plain `VERSION`: no hash is invented. A health endpoint and anything the interface displays report
  the composed value; nothing writes it back into `VERSION`.
- **Keep the manifests in sync with it** using the mechanism the stack profile names, with a test that
  fails when they disagree. The version is never hardcoded in code or markup: the build reads the file.
- **Release notes for every release,** one file per version, covering features, fixes, performance and
  rules, committed with the version bump. A release whose notes are missing is not a release.
- **Tag from the release branch,** `v` plus the contents of `VERSION`, with the notes as the tag message.
- **Dependency updates ride the next release:** they merge into `develop` like any other change.
- **A security fix may go straight to production:** cherry-pick the bump onto a
  `fix/SCRUM-123-<description>` branch from `master`, open the pull request against
  `master`, and cut a patch release so the image tag and the health endpoint stay traceable.
- **Dependency updates are scheduled, grouped and reviewed:** a weekly bot opens pull requests against
  `develop`, routine minor and patch bumps grouped per ecosystem, a major version on its own. The queue is
  read at review time rather than left to age.
- **Deploys are deliberate.** Nothing deploys `develop` automatically; a release is the only routine way
  production changes. A deploy from anywhere else is asked for by name, and the repository's deployment
  rule says where that is allowed.

---
<!-- from .rules/stack.md (python-react) -->

<!-- profile: python-react -->
<!-- coverage-gates: backend, frontend -->
# Stack profile: Python backend and React frontend in one repository

Supplies the commands the stack-blind rules leave to "your gates", for one repository with a Python
backend and a React frontend.

## Gates

```bash
ruff check . && ruff format --check .          # Python lint, security and formatting
pytest --cov                                   # backend tests, threshold in .coveragerc
cd frontend && npm run lint && npm run typecheck && npm run test:coverage
```

When dependencies change, add `pip-audit -r requirements.txt`, `pip-audit -r requirements-dev.txt` and
`npm audit --audit-level=high`.

## Tests

- Backend: `pytest` and `pytest-asyncio`, tests in `tests/`, mirroring the application package. Mock
  every external network call and use an in-memory or temporary database; a test never touches
  production state or a shared cache.
- Frontend: Vitest and React Testing Library, tests beside the component as `.test.tsx` or
  `.spec.tsx`.
- A component that renders a map or another measured library needs the container or the canvas mocked,
  or the DOM measurement throws where a browser would not.
- The paths jsdom cannot reach — real tile rendering, canvas capture behind an export, downloads — go in
  a Playwright suite against the built app, served locally, with the network stubbed.

## Dependencies

- Backend: `requirements.in` and `requirements-dev.in` are the sources; the `.txt` files are compiled and
  pinned with `==` by `pip-compile` in the image's Python, never edited by hand. A test compares the
  compiled files with their sources.
- Frontend: `package.json` and its lockfile are the pins; install with the lockfile and audit the whole
  tree, development tooling included.

## Shared web tools

The two web surfaces wind-map built are released in
[`amesclar/repo-tools`](https://github.com/amesclar/repo-tools), and this profile has both halves. Copy
them at their tags and pin the copy rather than writing the feature again (SCRUM-653).

- **The copyable version badge** — `copyable_version`, tag `copyable-version-v0.1.0`. It shows
  `v<version>` beside the app title in the toolbar and copies that version with the client details a
  ticket needs: the timezone and the browser, plus any field the app supplies. The app passes the
  version it already displays (the one `VERSION` plus the commit hash compose) and its own fields, so
  the tool owns no version source.
- **The feedback dialog and its router** — `feedback`, tag `feedback-v0.1.0`. `web/` holds the
  control and the dialog: the control sits in the toolbar's upper right, beside the settings control,
  and its `aria-label` is `Send feedback`. `api/` holds the FastAPI router, mounted as
  `app.include_router(build_router(settings_loader=...))`, where the loader is this repository's
  wiring and nothing else: it hands the tool its tracker project key, its labels, its per-address and
  global caps, its request caps and its proxy rules. The tool owns the form rules, the attachments and
  the tracker write; the app's own fields (a map zoom, a record id) travel in the tool's `extra`
  object and land on the issue as their own lines. `GET /api/feedback` answers whether the deployment
  is configured, so the UI hides the control rather than offering a form that cannot work.
- **A copy is pinned, never edited.** Record `repo`, `tag`, `path` and `sha256` for every copied file
  in `tools.lock`, and make a CI step refetch the tagged file and compare the hash with it, so an edit
  without a tag bump fails review. Both tools' `README.md` carry the wiring each half needs, and
  `ONBOARDING.md` step 11 has the lock entry and the CI step.

## Image

- The image is built from the lockfiles, scanned (Trivy; fixable HIGH and CRITICAL fail the build), runs
  as a non-root user, and a smoke test proves it answers on its health endpoint before the scan runs.

---
<!-- from .rules/local/container.md -->

# Local container and the running image (this repository)

- **Rebuild after every merge and every version bump,** so user verification happens on
  http://localhost:5005: `zsh -ic './scripts/rebuild-container.sh'`. A non-interactive shell never reads
  `~/.zshrc`, so the script must run through the user's interactive shell to see `CARTO_API_KEY`, the
  Jira variables and the feedback limits (SCRUM-262). Build details: the `rebuild-container` skill.
- **Verify the environment survived:** after the rebuild, `GET /api/config` must still report
  `feedback_enabled: true` and a non-empty CARTO key. A rebuild that answers
  `{"carto_api_key":"","feedback_enabled":false}` has lost them; fix it and say so instead of calling the
  build verified.
- **The running version carries the build hash (SCRUM-159):** the navbar badge and `GET /api/health` show
  `X.Y.Z-<short-hash>`, while `VERSION`, `package.json` and the tags stay `X.Y.Z`. A build for user
  testing bumps `PATCH` with no notes and no tag: it is not a release.
- **Kiro rebuilds it after every task** through `.kiro/hooks/rebuild-wind-map.json`. Freebuff has no
  project hooks, so there the rebuild is the rule above, run by hand.

---
<!-- from .rules/local/deployment.md -->

# Deployment here is Google Cloud and deliberate (SCRUM-223)

- **What counts:** anything that reaches the running Google Cloud service or its image registry — the
  `deploy-cloud-run.yml` workflow, `gcloud builds submit`, `gcloud run deploy` and a manual push to
  Artifact Registry.
- **Only from `master`, and only for a release:** a `develop` merge rebuilds the local container
  (`scripts/rebuild-container.sh`) and stops there. Production changes when `develop` is merged into
  `master` for a version bump.
- **Exception — user testing:** a feature may be deployed from its own branch only when the user asks for
  it and names the branch. Trigger it from the Actions tab (`workflow_dispatch`); its `VERSION-<sha>` tag
  keeps that build identifiable, and the next release replaces it.
- **Never** add an automatic deploy trigger for `develop` or a feature branch, and never deploy a branch
  the user did not name.
- **Report** every Google Cloud deploy in the summary, with the branch and the image tag.
- **The deployed service is part of the review:** `GET /api/config` on it still reports the CARTO key and
  the feedback flags, and the smoke test after a deploy proves the app answers.

---
<!-- from .rules/local/documentation.md -->

# Documentation shape (this repository)

The core rules say documentation moves with the code. These are the paths and the format here.

- **`docs/product-requirements.md` is unnumbered `# ` sections in file order:** the requirement in prose,
  then its `+` implementation notes, each naming the ticket that added it. Keep that shape and exactly
  these titles, and keep each one on a single line so the documentation test can find it:
  - the request itself: `summary`, `weather data`, `map data`, `location`, `data presentation`;
  - one section per feature: `ocean currents`, `ocean waves`, `tides in the pop-ups`, `nautical seamarks`, `nautical paper chart`, `CHS chart`, `Seamap base style`, `B.C. depth context`, `satellite clouds`;
  - the cross-cutting sections: `data persistence`, `units`, `ui design`, `containerization`, `quality and security checks`, `access control`, `database replication`, `cloud infrastructure`, `self-hosted Open-Meteo fallback`, `shared weather layer`, `deployment`, `deployment trigger`, `versioning`, `git and code layout`, `testing and documentation`, `performance`.

  A new capability gets its own section in the matching group, not a new top-level group, and `pytest
  backend/tests/test_docs.py` fails when a `# ` heading is not in this list.
- **Where a document lives (SCRUM-362):** the README is the front page and stays under 15 KB: what the
  app is, the screenshot, the architecture map, the REST route table, a quick start and links. Detail
  goes to `docs/`: the feature walkthrough to `docs/features.md`, route parameters and limits to
  `docs/api.md`, running and hosting to `docs/deployment.md`, local setup, tests, CI and releases to
  `docs/development.md`, the deployed-service runbook to `docs/operations.md`, and the requirements
  record to `docs/product-requirements.md`. `docs/README.md` indexes the set, and every document it lists
  must be linked from it. Add a new page to that index rather than growing the README, and keep every
  relative link and image path resolving.
- **The documentation tests are the gate:** `pytest backend/tests/test_docs.py` checks the architecture
  map, the REST route table, the requirements section list, the documentation index, the README size and
  every relative link; `backend/tests/test_version.py` checks the version trail and
  `backend/tests/test_requirements_sync.py` the compiled pins.

---
<!-- from .rules/local/jira.md -->

# Jira writes, links and estimates (this repository)

The tracker is Jira, project `SCRUM`. The core rules say when a ticket and a link are required; this file
holds this repository's mechanics.

- **Every write goes through the agent's own account:** issue, comment, transition, link, attachment,
  estimate and resolution all use `python scripts/jira_agent.py` (`create`, `comment`, `transition`,
  `set`, `link`, `attach`, `myself`), so the history shows what the agent did. Do not write through
  the Jira integration, which acts as the human account.
- **Screenshots and logs (SCRUM-535):** attach them with
  `attach <KEY> --file <path> [--name <name>]`. It uploads one file to the issue as the agent
  account and prints the attachment ids, so evidence goes through the same path as the report.
- **Reads** (search, get issue, permissions) may use the integration tools.
- **Credentials (SCRUM-313):** the token is read from `FREEBUFF_JIRA_KEY`, or from the variable named with
  `--key-variable` — use `KIRO_JIRA_KEY` when Kiro is the tool writing, so each bot authors its own
  writes. Never write a token, or part of one, into the repository, a command line, a log or a ticket.
- **Check the identity:** `python scripts/jira_agent.py myself` (with `--key-variable KIRO_JIRA_KEY` for
  the second) prints the account a key belongs to; do that before claiming who authored something.
- **The environment matters:** a non-interactive agent shell does not read the profile, so run it as
  `zsh -ic 'python scripts/jira_agent.py …'`, through the project venv when the shell's `python` is older
  than 3.14.
- **Errors:** the script prints one line naming the rejected fields and exits non-zero; it never prints
  the token or Jira's response body. Its docstring documents the rest.
- **Story points** live in Jira's "Story point estimate" field, `customfield_10016` — not "Story Points".
  Set it on create or with `set --fields '{"customfield_10016": <n>}'`.
- **Issue types:** `Story`, `Task` and `Epic` are accepted; `Feature` fails with
  `Jira returned 400: issuetype`.
- **Dependency links:** `Blocks` (the blocker is the `inwardIssue`, the blocked ticket the `outwardIssue`,
  so the blocked ticket shows "is blocked by") and `Relates` for loose or parallel connections; hierarchy
  is the parent field. Create the tickets, then the links, then verify with `getJiraIssue` or
  `issue in linkedIssues(SCRUM-117)`.
- **Unclear writes:** ask before recalling a token or rewriting a description; a comment is the cheap way
  to correct the record.

---
<!-- from .rules/local/quality-gates.md -->

# Quality gates here (this repository)

The core rules set the policy; the `python-react` profile sets the commands. These are this repository's
current numbers and jobs.

- **Coverage baselines (SCRUM-349):** as of 2026-11-29 the backend measures 97.30% against a `fail_under`
  of 97 in `.coveragerc`, and the frontend 94.31 / 87.37 / 93.25 / 96.04 across statements / branches /
  functions / lines against 94 / 87 / 93 / 96 in `vitest.config.ts`. Both gates sit at the baseline
  rounded down, so they fail on a drop instead of tolerating one.
- **The end-to-end suite (SCRUM-352)** covers what jsdom cannot reach — real Leaflet initialisation, tile
  layers, the canvas capture behind PNG export and the base-map export restrictions — in
  `frontend/e2e/`, run by `cd frontend && npm run e2e` (Chromium only, network stubbed, throwaway
  database). Its CI job is non-blocking until it has a stable green history; make it required in branch
  protection then, and remove the flag at the same time. A red E2E stops a merge by rule even
  though branch protection cannot require it yet: the merge gate wants every check green, E2E
  included, and the job writes its outcome, ticket and failing specs into the run summary, so a
  failure is visible on an otherwise green run (SCRUM-425).
- **Dev tooling is audited too (SCRUM-419):** a high or critical advisory in `requirements-dev.txt` or in
  the npm development tree fails CI rather than waiting for Dependabot.
- **The rule files have their own test:** `backend/tests/test_ai_rules_sync.py` runs
  `python scripts/rules.py check` plus the cases the design named (a hand-edited vendored file, an
  unapproved override, an unknown stack) on a throwaway copy.

---
<!-- from .rules/local/tooling.md -->

# Rules plumbing in this repository (wind-map)

- **The `.rules/` layers are the source of truth.** `.rules/core/*.md` is vendored byte-identical from
  the upstream `ai-rules` repository at the tag `rules.json` names, `.rules/stack.md` is the
  `python-react` profile, `.rules/group/*.md` holds the development group's own rules and
  `.rules/local/*.md` the rules only this repository needs. Do not edit `.rules/core` or
  `.rules/stack.md`: `python scripts/rules.py check` fails when they differ from the pinned tag.
- **The upstream is published (SCRUM-422).** https://github.com/amesclar/ai-rules is the one source of
  the core and the profiles, and its `v*` tags are protected. There is no copy of it in this tree
  (SCRUM-426): change a rule upstream, then pin the new tag with `sync`.
- **One generator, every target.** `python scripts/rules.py render` writes `AGENTS.md`, `GEMINI.md`,
  `.config/antigravity/instructions.md`, `.kiro/steering/00-project-rules.md` and `.freebuff/rules.md`
  from `rules.json`. A pytest test fails when one is stale, so a rule change never lands without them.
- **Pinning a new upstream tag:** `python scripts/rules.py sync vX.Y.Z` vendors it and rewrites every
  target; review the diff as a rule change, because that is what it is.
- **Check before pushing:** `python scripts/rules.py check` — it also fails on a hand-edited vendored
  file, an override upstream did not open, a parameter below its floor and a stack with no profile.
- **Kiro reads only `.kiro/steering/`,** so that directory holds one generated file and nothing else.
- **Freebuff** reads up to 64,000 characters of `.freebuff/rules.md`, which carries the same body plus the
  workflow inventory: the skills in `.agents/skills/` and the Kiro post-task hook. The limit is checked on
  every render. Do not copy skills into `.freebuff/skills/`; Freebuff already loads `.agents/skills/`.
- **A workflow is a skill.** `.agents/skills/<name>/SKILL.md` explains how to do something and stays
  tool-neutral; these rules say what must be done.
- **Overrides are data, not edits.** A rule the upstream marks `overridable` can be replaced in
  `rules.json` with `rule`, `text`, `by`, `approved` (the link that approved it) and `base_sha` (the hash
  of the core file when it was approved); the rendered file then carries
  `<!-- overridden: <rule> by <by> (<approved>) -->`. Strengthen what the core says; never weaken it.

---

# Workflow inventory for Freebuff

Freebuff has no project hooks and does not discover a workflow on its own: this section is generated
from the paths `rules.json` names.

## Skills

Freebuff loads these from `.agents/skills`; do not copy them somewhere else.
Load one when the task matches its description.

- `ci-checks` — Run the same checks as GitHub CI (ruff, pytest with coverage, eslint, tsc, vitest with coverage, audits, AI rule sync) before committing or pushing wind-map changes. Use before every push and before saying a task is done. (`.agents/skills/ci-checks/SKILL.md`)
- `rebuild-container` — Rebuild the wind-map Docker image and restart the local container on port 5005 so the running app reflects the latest code. Use after changing app code when the user wants to see it running, or to verify the Docker build. (`.agents/skills/rebuild-container/SKILL.md`)
- `release` — Cut a wind-map release vX.Y.Z by bumping VERSION and frontend/package.json, authoring release notes, merging develop into master, and tagging. Use when the user asks to release, tag, or bump the version. (`.agents/skills/release/SKILL.md`)
- `spec-workflow` — Plan and implement a SCRUM ticket as a Kiro-style spec in .kiro/specs/<ticket>/ (requirements or bugfix, design, tasks). Use for any feature or bug fix bigger than a one-line change, or when the user asks for a spec, design or task plan. (`.agents/skills/spec-workflow/SKILL.md`)

## Post-task hooks

- `.kiro/hooks/rebuild-wind-map.json` (PostTaskExec): Rebuild and restart wind-map container. After every agentic task, rebuilds the Docker image and restarts the container so the running app always reflects the latest code changes.
