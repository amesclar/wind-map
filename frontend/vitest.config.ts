import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// Reuses plugins and `define` (__APP_VERSION__) from vite.config.ts (SCRUM-92).
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // The Playwright specs in `e2e/` are their own runner (SCRUM-352): vitest's default include
      // matches `*.spec.ts`, and loading them here fails on Playwright's `test()`.
      exclude: [...configDefaults.exclude, 'e2e/**'],
      // Only used with `npm run test:coverage` (SCRUM-108). Ratcheted to the measured baseline
      // on 2026-11-29 (SCRUM-349): statements 94.31, branches 87.37, functions 93.25, lines 96.04,
      // rounded down. Raise these as the baseline climbs; lower one only with a linked ticket.
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        // `src/vendor` is a copy of a tool published at a tag: its own repository's suite proves it
        // and tools.lock pins the bytes (SCRUM-652), so measuring it here would dilute the floors
        // that describe wind-map's own code.
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.d.ts', 'src/vendor/**'],
        reporter: ['text-summary', 'lcov'],
        thresholds: { statements: 94, branches: 87, functions: 93, lines: 96 },
      },
    },
  }),
);
