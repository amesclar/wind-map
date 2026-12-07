# Quality gates here (this repository)

The numbers are the point of these rules, and their history explains why some of them look the way they
do.

The end-to-end suite runs Chromium only, against a network-stubbed server and a throwaway database: it is
slow enough that it cannot gate every merge yet, so its job stays advisory until it has a stable green
history, and the plan is to make it required in branch protection at that point and remove the flag in the
same change (SCRUM-425). Branch protection cannot require a non-blocking job, so the merge gate is the
enforcement meanwhile: a red E2E stops a merge by rule even though no check enforces it. The job writes
its outcome, the ticket and the failing specs into the run summary, so a failure is visible on a run that
otherwise looks green.

The rule-file test runs on a throwaway copy so it can break things on purpose: a hand-edited vendored
file, an unapproved override and an unknown stack each have to fail `check`, and a copy that cannot fail
them is not protecting anything.
`backend/tests/test_ai_rules_sync.py` is the rule files' own test: it runs `python scripts/rules.py check`
and the cases the design named, so a green run of the suite means the pin, the overrides and the stack
were all exercised rather than assumed.
