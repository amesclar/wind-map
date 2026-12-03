#!/usr/bin/env node
/**
 * Regenerate docs/screenshot.png from the running container (SCRUM-504).
 *
 * The README image has to look the same every time, so this presets the stored layer settings
 * instead of clicking through Map Settings: the wind colour gradient is off by default (SCRUM-124),
 * and a hand capture that forgets it produces a dark map with no colour field.
 *
 * Usage, with the container running on 5005:
 *
 *     cd frontend && npm run screenshot
 *
 * SCREENSHOT_URL, SCREENSHOT_OUTPUT and SCREENSHOT_SETTLE_MS override the defaults.
 *
 * Geolocation is stubbed away before the app starts (SCRUM-516): the capture frames the Oak Harbor
 * fallback instead of waiting on the startup position, and it never asks for the permission.
 */
import { chromium } from '@playwright/test';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const URL_BASE = process.env.SCREENSHOT_URL ?? 'http://localhost:5005';
const OUTPUT = process.env.SCREENSHOT_OUTPUT ?? resolve(HERE, '../../docs/screenshot.png');
const SETTLE_MS = Number(process.env.SCREENSHOT_SETTLE_MS ?? 9000);
const VIEWPORT = { width: 1600, height: 814 };

async function assertRunning() {
  const health = await fetch(`${URL_BASE}/api/health`).catch(() => null);
  if (!health?.ok) {
    throw new Error(`no app answering at ${URL_BASE}; start it with ./scripts/rebuild-container.sh`);
  }
}

async function main() {
  await assertRunning();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      // Startup asks for the user's position and waits out a 4 s timeout before falling back to Oak
      // Harbor, and a headed browser can raise the permission prompt (SCRUM-516). The capture wants
      // that fallback frame, so the API is removed before the app reads it.
      Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
      localStorage.setItem('wind_color_overlay_visible', 'true');
      localStorage.setItem('wind_overlay_visible', 'true');
      localStorage.setItem('map_tile_layer', 'carto_dark');
    });
    const grid = page
      .waitForResponse((response) => response.url().includes('/api/weather/grid'), { timeout: 60_000 })
      .catch(() => null);
    await page.goto(URL_BASE, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('.leaflet-tile-loaded', { timeout: 30_000 });
    if (!(await grid)?.ok()) {
      throw new Error('the wind grid never arrived, so the barbs and gradient would be missing');
    }
    await page.waitForTimeout(SETTLE_MS);
    await mkdir(dirname(OUTPUT), { recursive: true });
    await page.screenshot({ path: OUTPUT });
    const { size } = await stat(OUTPUT);
    console.log(
      `screenshot: ${OUTPUT} (${VIEWPORT.width} x ${VIEWPORT.height}, ${Math.round(size / 1024)} KB)`,
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`screenshot: ${error.message}`);
  process.exitCode = 1;
});
