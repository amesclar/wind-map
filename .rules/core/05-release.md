<!-- rule: release -->
# Releases and versions

- **One source for the version.** A `VERSION` file holds plain semver `MAJOR.MINOR.PATCH` with no `v`.
  Nothing else is the version.
- **Keep the manifests in sync with it** using the mechanism the stack profile names. A test fails when
  they disagree, and the version is never hardcoded in code or markup: the build reads the file.
- **Release notes for every release,** one file per version, covering features, fixes, performance and
  rules, committed with the version bump. A release whose notes are missing is not a release.
- **Tag from the release branch,** `v` plus the contents of `VERSION`, with the notes as the tag message.
- **Dependency updates ride the next release.** They merge into `{trunk}` like any other change, and
  `{trunk}` deploys nothing.
- **A security fix may go straight to production:** cherry-pick the bump onto a
  `fix/{project_key}-123-<description>` branch from `{release_branch}`, open the pull request against
  `{release_branch}`, and cut a patch release so the image tag and the health endpoint stay traceable.
- **Dependency updates are scheduled, grouped and reviewed:** a weekly bot opens pull requests against
  `{trunk}`, routine minor and patch bumps grouped per ecosystem, a major version on its own. The queue is
  read at review time rather than left to age.
- **Deploys are deliberate.** Nothing deploys `{trunk}` automatically; a release is the only routine way
  production changes. A deploy from anywhere else is asked for by name, and the repository's deployment
  rule says where that is allowed.
