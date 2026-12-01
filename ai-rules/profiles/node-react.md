<!-- profile: node-react -->
# Stack profile: Node with React

Supplies the commands the stack-blind rules leave to "your gates", for a front end built with Node and
React.

## Gates

```bash
npm ci
npm run lint             # eslint, zero warnings
npm run typecheck        # tsc, noUnusedLocals and noUnusedParameters included
npm run test:coverage    # vitest with the thresholds in vitest.config.ts
npm audit --audit-level=high   # the whole tree, development tooling included
```

Run every command CI runs before you push.

## Tests

- Vitest and React Testing Library; tests beside the component as `.test.tsx` or `.spec.tsx`.
- A component that renders a map or another measured library needs the container or the canvas mocked,
  or the DOM measurement throws where a browser would not.
- A path that only a real browser reaches — canvas capture, tiles, downloads — belongs in an end-to-end
  suite (Playwright against the built app, served locally, network stubbed), not in jsdom.

## Dependencies

- `package.json` and its lockfile are the pins; install with the lockfile (`npm ci`), never by hand.
- `npm audit` covers the whole tree: a high advisory in development tooling fails the build too, because
  letting it wait for the bot is how a known advisory sits in a repository for a week.

## Build

- The build is reproducible from the lockfile, and the version it displays comes from the project's
  version source rather than a constant in the code.
