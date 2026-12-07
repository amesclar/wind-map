<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/local/container.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Local container and the running image (this repository)

- **Rebuild after every merge and every version bump,** so user verification happens on
  http://localhost:5005: `zsh -ic './scripts/rebuild-container.sh'`. A non-interactive shell never reads
  `~/.zshrc`, so the script runs through the user's interactive shell to see `CARTO_API_KEY`, the Jira
  variables and the feedback limits (SCRUM-262). Build details: the `rebuild-container` skill.
- **Verify the environment survived:** after the rebuild, `GET /api/config` must still report
  `feedback_enabled: true` and a non-empty CARTO key. A rebuild that answers
  `{"carto_api_key":"","feedback_enabled":false}` has lost them; fix it, and say so rather than calling
  the build verified.
- **The running version carries the build hash (SCRUM-159):** the navbar badge and `GET /api/health` show
  `X.Y.Z-<short-hash>`, while `VERSION`, `package.json` and the tags stay `X.Y.Z`. A build for user
  testing bumps `PATCH` with no notes and no tag: it is not a release.
- **Kiro rebuilds it after every task** through `.kiro/hooks/rebuild-wind-map.json`; Freebuff has no
  project hooks, so there it is the rule above, run by hand.
