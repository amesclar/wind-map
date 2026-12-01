# Release Review Cadence (SCRUM-358)

What the review behind the audit tickets is, when it runs, and what it must leave behind. It is not a
release gate: CI gates the release, the review produces tickets.

## When it runs

- **Every release, automated.** Nothing to do: the Backend, Frontend, Docker and CodeQL jobs already
  run `test_docs`, `test_version`, `test_ai_rules_sync`, `pytest --cov` with `ruff`, `eslint`, `tsc`
  and `vitest --coverage`, `pip-audit` for both requirements files, `npm audit` over every dependency
  (dev tooling included) and the Trivy image scan, and the Cloud Run smoke test proves the deploy
  answers. The review adds no blocking step to this list.
- **Every minor release (`x.Y.0`), and any patch that touches dependencies, authentication or the
  CSP.** The deep review below, a handful of times a year.
- **Never by version parity.** `0.14.2` is the twentieth set of notes, there is no stable/edge
  channel, and an even-numbered patch is not structurally different from an odd one. Gating on
  parity would skip exactly the releases that change dependencies.
- **Between releases:** Dependabot's weekly PRs plus a periodic `pip-audit` / `npm audit` pass cover
  drift; the deep review is about structure, not advisories.

## The checklist

1. **Documentation.** `pytest backend/tests/test_docs.py` green; `README.md` under 15 KB and its
   architecture map naming only files that exist; `docs/` pages still true (features, API routes and
   limits, deployment, development, operations); `docs/product-requirements.md` sections matching the
   allowed titles; no document pointing at a file, route or setting that has gone.
2. **Dependencies.** `pip-audit -r requirements.txt`, `pip-audit -r requirements-dev.txt` and
   `npm audit` clean, or every finding has a ticket; `pytest backend/tests/test_requirements_sync.py` green; the Dependabot queue
   read (`gh pr list --label dependencies`) and anything stale merged or closed with a reason.
3. **Maintainability, five axes.** *Size* — every source file under ~400 lines (list the largest);
   *duplication* — a helper used twice is shared, not copied (retries, pop-up builders, cache keys);
   *coupling* — a module's imports stay inside its layer, and a service does not reach into the web
   layer; *coverage and tests* — the coverage gates are at or above the measured baseline, and the
   suite has no test that only asserts a mock; *churn* — the files changed most often since the last
   minor are the ones worth splitting next.
4. **Security and configuration.** Security headers on every response (including HSTS and
   Permissions-Policy), the CSP exception still justified in a comment, rate limits on the proxied
   endpoints, no secret in the repository or in a client bundle, and `GET /api/config` on the deployed
   service still reporting the CARTO key and the feedback flags.

## Recording the outcome

One line in the release notes, and nothing more:

```
Review: YYYY-MM-DD — clean
Review: YYYY-MM-DD — follow-ups SCRUM-nnn, SCRUM-nnn
```

The tickets named there are opened before the release is tagged, so a follow-up cannot be lost with
the notes. A clean review says so; it does not leave the line out.
