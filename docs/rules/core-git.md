<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/core/01-git.md.
     Change a rule there, then run: python scripts/rules.py render -->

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
