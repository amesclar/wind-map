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
