import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright smoke suite (SCRUM-352): the built app served by uvicorn, upstream stubbed.
 *
 * Chromium only. The suite exists to cover what jsdom cannot — real Leaflet initialisation, tile
 * layers, the canvas capture — and one engine reaches every one of those code paths; a second
 * browser would double the CI minutes for no new coverage of the map, and Safari's WebKit build is
 * not available on the Linux CI runners anyway.
 *
 * Build first: `npm run e2e` does `npm run build` and then runs the suite.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // One worker: every spec shares the same uvicorn process and its SQLite cache.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:5055',
    // The app asks for the startup position; the suite relies on the Oak Harbor fallback, so the
    // denial is declared rather than left to Playwright's default (SCRUM-516). No spec needs the
    // permission, and an empty set keeps a prompt from ever appearing in a headed run.
    permissions: [],
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bash e2e/serve_app.sh',
    url: 'http://127.0.0.1:5055/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
