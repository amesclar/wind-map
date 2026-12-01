# Onboarding a repository onto the shared rules

Written to be followed start to finish by someone who has not done it before. The first run of this
document is the one that produced its "what actually got stuck" section; treat that section as part of
the instructions.

You need: write access to your own repository, and read access to this one. Nothing else — no package
registry, no bot, no service.

## 1. Look before you copy

Read `manifest.json` and one core file. You are copying text you will be expected to keep, and the point
of the split is that only part of it is yours to change.

- `core/` is policy. It applies to you almost as it stands; the `{placeholders}` are filled by your
  `rules.json`.
- `profiles/<stack>.md` is mechanism. If your stack has no profile, you will write `.rules/stack.md`
  (step 6).
- Your own rules go in `.rules/group/` and `.rules/local/`. They are appended, so they never fight the
  core and never need a merge.

## 2. Copy the generator

`scripts/rules.py` — about 400 lines, standard library only, no dependency to install, and it runs on
Python 3.9 or newer.

```bash
mkdir -p scripts
# from a repository that already has it, or from the copy upstream publishes in its own docs
cp ../wind-map/scripts/rules.py scripts/rules.py
chmod +x scripts/rules.py
```

The generator is code inside your repository: review it, and pin your upgrade of it to a pull request
of its own. It is the one file whose update is not part of the rule diff.

## 3. Write `rules.json`

Pick your stack from `profiles/`, fill the parameters, list the files your tools read.

```json
{
  "upstream": "https://github.com/<org>/ai-rules",
  "ref": "v0.1.0",
  "stack": "python-fastapi",
  "params": {
    "project_key": "WIND",
    "tracker": "Jira",
    "trunk": "develop",
    "release_branch": "master",
    "required_checks": "Backend and Frontend",
    "backend_coverage": 90
  },
  "targets": [
    { "path": "AGENTS.md", "variant": "rules" },
    { "path": "CLAUDE.md", "variant": "rules" }
  ],
  "overrides": []
}
```

- `project_key` is required; the rest have defaults, which you should override — a default is a
  placeholder, not an answer.
- A parameter above the manifest's floor is allowed and encouraged. Below it, `check` refuses.
- `targets` is the list of files the tools read, not a fixed set: add one line when you adopt a tool.

## 4. Pin and render

```bash
python scripts/rules.py sync
```

This vendors `core/` and your profile into `.rules/`, writes `.rules/upstream.json` (the upstream
manifest at the tag, with the sha256 of every vendored file) and renders every target. Read the rendered
`AGENTS.md`: that is what your agents will follow, and it is the change you are asking the group to
approve.

## 5. Check it, then make the check real

```bash
python scripts/rules.py check   # must print OK and exit 0
```

Add the workflow from `README.md` (`.github/workflows/rules.yml`) and make `rules check` a required
check on your integration and release branches. From here on, a hand edit to a generated file or a
vendored core file fails CI, and so does an override without an approval link.

Try it once, deliberately, so you have seen it:

```bash
echo "<!-- edited -->" >> .rules/core/02-tests.md
python scripts/rules.py check   # FAIL vendored core edited by hand: 02-tests.md
git checkout .rules/core/02-tests.md
```

## 6. If your stack has no profile

`check` will say `no stack profile for '<stack>': the gates are undefined`. That is not a bug: nothing in
the policy knows what your gate commands are, and a profile that invented them would be guessing.

Write `.rules/stack.md` yourself, starting from `profiles/generic.md`, with a `## Gates` section holding
the exact commands — for example `make build && make test && make lint` — and a line for each of the
four gates. Nothing else is required; the core rules read it as text.

`check` accepts it (with a warning that it is hand-written) and the completion rule now has something to
point at. Propose the file upstream as `profiles/<stack>.md`; when it lands, `sync` replaces yours and the
warning goes away. Keep anything you added beyond the gates in `.rules/local/`, which never gets
overwritten.

## 7. Add a rule of your own

```bash
printf '# Our rules\n\n- Every migration is reversible.\n' > .rules/group/migrations.md
python scripts/rules.py render
```

It appears in every target after the core and the profile. No approval is needed: it is your group's
rule, in your copy, reviewed by your reviewers.

## 8. Override a rule, once, with permission

Find the rule id at the top of the core file (`<!-- rule: tests -->`), check that `manifest.json` lists it
as `overridable`, and add an entry with the text, the approval link and the current hash of the core file:

```bash
python -c 'import hashlib; print(hashlib.sha256(open(".rules/core/02-tests.md","rb").read()).hexdigest())'
```

```json
{
  "rule": "tests",
  "text": "# Test rules\n\n- Every endpoint has a contract test.\n- Unit coverage stays above 90%.",
  "by": ".rules/group/api.md",
  "approved": "https://github.com/<org>/ai-rules/issues/12",
  "base_sha": "<the hash you just printed>"
}
```

`render` then carries `<!-- overridden: tests by .rules/group/api.md (…/issues/12) -->` in the file the
agents read, so the next person sees what was replaced and who agreed. If the upstream later changes that
rule, `sync` warns and the override comes back for review.

## 9. Keep it current

Schedule the update workflow (`README.md`) or run `sync vX.Y.Z` by hand after a tag. Either way it
arrives as a pull request whose diff is the rule change. Review it as one.

## What actually got stuck on the first onboarding

The friction, recorded so the instructions above can absorb it:

| Where | What happened | What changed |
| :--- | :--- | :--- |
| First `sync` | `rules.json` was written with no `stack` and the first run died on a `KeyError` instead of a message | `stack` is validated by `check` and by `sync` before anything is copied; the message names the missing gates |
| First `sync` | a typo in a parameter name was silently ignored, so the placeholder rendered empty | unknown parameter names are rejected, not ignored |
| Choosing a threshold | copying the old 97% gate looked like a free win until the first week of red CI | the floor is a floor, not a target: start at your measured baseline rounded down |
| Pinning | `sync v1.0.0` against a directory at `v0.9.0` would have vendored the wrong text quietly | a local upstream must match the tag it is asked for, and the tag must match `manifest.json`'s version |
| First override | the entry was written without `approved`, and the file looked fine in the editor | `check` fails without the approval link, and the provenance line is rendered where the agents read it |
| Updating | the hash in `base_sha` was forgotten, so nothing warned when the rule changed upstream | `base_sha` is required, and a mismatch prints the warning on every `sync` |
| Editing | a reviewer "fixed" a typo in `.rules/core/02-tests.md` | the check fails on a vendored edit; the typo goes upstream, which is the point |

## What the repository must do for itself

The copy is yours, so the guarantee is yours:

- `rules check` required on `develop` and `master` (or `main`), not merely running.
- The generator reviewed like any other script, and upgraded on purpose.
- The override list read at review time — a line in the release review, once a quarter, is enough.
- Someone who knows why each override exists.
