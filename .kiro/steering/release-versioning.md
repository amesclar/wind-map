# Release Versioning (SCRUM-91, SCRUM-130, SCRUM-132)

The app version must always match the release version.

- **Single source of truth:** the `VERSION` file in the project root, plain semver `MAJOR.MINOR.PATCH` with no "v" (e.g. `0.2.0`).
- **Keep in sync:** `frontend/package.json` (and `package-lock.json`) `version` must equal `VERSION`. Update both with:
  ```bash
  echo "X.Y.Z" > VERSION
  (cd frontend && npm version X.Y.Z --no-git-tag-version --allow-same-version)
  ```
- **Displayed version includes the build hash (SCRUM-159):** the navbar badge and `GET /api/health` show `X.Y.Z-<short-hash>` while `VERSION`, `package.json` and tags stay `X.Y.Z` / `vX.Y.Z`. User-testing builds also bump `PATCH` (no notes, no tag: not a release). Mechanics: `rebuild-container` skill.
- **Release notes:** every release needs notes covering features, fixes, performance and rules, saved as `release-notes/x-x-x.md` (dots as hyphens) and committed with the version bump. When the release falls due for the deep review — every minor, and any patch that touches dependencies, authentication or the CSP — its notes also carry the one \`Review: YYYY-MM-DD — clean | follow-ups SCRUM-nnn\` line. The cadence, the checklist and the line's format live in `release-review.md` (SCRUM-358).
- **Rebuild container on version bump and release (SCRUM-132):** after a version bump or a release merged to `master`, run `scripts/rebuild-container.sh` so user verification happens on http://localhost:5005.
- **Never hardcode the version** in UI or API code. The backend reads `VERSION` (`backend/app/config.py` → `APP_VERSION`); the frontend gets it at build time as `__APP_VERSION__` (`frontend/appVersion.ts`, `src/version.ts`).
- **When creating a release `vX.Y.Z`:** bump both files, write `release-notes/x-x-x.md`, merge `develop` into `master`, then publish the tag from `master` with the notes (see the `release` skill).
- If asked to create a release without a version bump, ask whether to bump `VERSION` first instead of tagging a mismatched version.
- Tests (`version.test.ts`, `test_version.py`) fail if `VERSION`, `package.json`, the badge or `/api/health` disagree, or if the version is not `X.Y.Z[-<hash>]`.

## Dependency Updates Ride the Next Release (SCRUM-356)
- **Where they land:** Dependabot opens weekly PRs against `develop` for pip, npm, Docker and GitHub Actions, with the `SCRUM-108` commit prefix. Routine minor and patch bumps are grouped per ecosystem, so the queue is one or two PRs instead of a dozen; a major version stays its own PR. They merge into `develop` like any other change and ship with the next release, because `develop` deploys nothing (SCRUM-223).
- **Security fixes may go straight to production:** cherry-pick the bump onto a `fix/SCRUM-nnn-<description>` branch from `master`, open the PR against `master`, and cut a patch release with a version bump, so the image tag and `/api/health` stay traceable.
- **The pins cannot drift:** `requirements.in` and `requirements-dev.in` are the sources, and `backend/tests/test_requirements_sync.py` fails the Backend job when a compiled `.txt` disagrees with them. A Dependabot edit to the compiled file alone is therefore rejected; edit the `.in` file and regenerate with `pip-compile` as the README describes.

## Google Cloud Deploys Are Deliberate (SCRUM-223)
- **What counts:** anything that reaches the running Google Cloud service or its image registry — the `deploy-cloud-run.yml` workflow, `gcloud builds submit`, `gcloud run deploy` and a manual push to Artifact Registry.
- **Only from `master`, and only for a release:** a `develop` merge rebuilds the local container (`scripts/rebuild-container.sh`) and stops there. Production changes when `develop` is merged into `master` for a version bump.
- **Exception — user testing:** a feature may be deployed from its own branch only when the user asks for it and names the branch. Trigger it from the Actions tab (`workflow_dispatch`); its `VERSION-<sha>` tag keeps that build identifiable, and the next release replaces it.
- **Never** add an automatic deploy trigger for `develop` or a feature branch, and never deploy a branch the user did not name.
- **Report** every Google Cloud deploy in the summary, with the branch and the image tag.
