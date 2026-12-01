<!-- profile: generic -->
# Stack profile: generic (no toolchain named)

For a repository whose stack has no upstream profile yet. It names the four gates every stack has, and
no command for them: that is the point of splitting policy from mechanism.

## Gates

Write the exact commands in the copy's `.rules/stack.md`, under `## Gates`, before you rely on this
profile. The four gates are:

1. **Build** the artifact the repository ships, or the reason there is none.
2. **Test** with coverage, over the suite the change touches.
3. **Lint and format-check** with the project's own linter.
4. **Audit** the dependencies of every ecosystem the repository uses.

A profile that names no gates cannot satisfy the completion rule, so `generic` is a starting point, not
an answer: replace it, and propose the profile upstream when it works.

## Tests

- Tests live beside the code they cover, in the runner the project already uses.
- Mock every external network call; a test never touches production state or a shared cache.
- A path only a real browser, database or device can reach belongs in an integration suite, run against
  a built artifact with the outside world stubbed.

## Dependencies

- One lockfile per ecosystem, committed, installed by the lockfile, never edited by hand.
- The audit runs over the whole tree, development tooling included.
