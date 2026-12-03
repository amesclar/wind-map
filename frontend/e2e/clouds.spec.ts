import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/**
 * The satellite clouds in the exported image (SCRUM-499, SCRUM-508, SCRUM-513).
 *
 * Two defects reached `main` while the jsdom tests passed, because jsdom has no tiles, no real
 * screenshot and no canvas: the layer faded at 0.45 over a light base, where an opaque light-grey
 * sheet changes nothing the eye can see, and the capture drew every tile at full opacity, so the
 * clouds landed solid on the exported image and hid the base map. This spec is the guard: it stubs
 * nowCOAST and the base tiles with known flat colours, exports a real PNG through the real dialog,
 * and reads that PNG back.
 *
 * Both treatments get a case, because they fail differently. Over a light base the imagery
 * multiplies (`CLOUD_MULTIPLY_CLASS` at `CLOUD_OPACITY_ON_LIGHT`), which darkens every channel; over
 * a dark base it fades at `CLOUD_OPACITY_ON_DARK`, a plain source-over composite the base still
 * shows through. A capture that ignored the layer's opacity, or a fade at the wrong strength, would
 * pass a light-base-only suite.
 */

/** A 1x1 solid PNG; the browser stretches it over the 256 px tile, so the map is one flat colour. */
const SOLID_PNG = (base64: string) => Buffer.from(base64, 'base64');
/** rgb(150, 200, 160): the stubbed OSM Light tile. */
const LIGHT_BASE_PNG = SOLID_PNG(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mOYdmIBAAP2Af/kOJZRAAAAAElFTkSuQmCC',
);
/** rgb(40, 100, 60): the stubbed CARTO Dark tile, dark enough that a fade cannot hide in it. */
const DARK_BASE_PNG = SOLID_PNG(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mPQSLEBAAGAAMmnyhdoAAAAAElFTkSuQmCC',
);
/** rgb(200, 200, 200): the stubbed nowCOAST answer, the shape of the real sheet. */
const CLOUD_PNG = SOLID_PNG(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mM4ceIEAAS0Alko01LsAAAAAElFTkSuQmCC',
);
const BASE_GREEN = 200;
const CLOUD_GREY = 200;
/**
 * What a correct 0.6 fade leaves over the dark stub: 0.6 x 200 + 0.4 x (40, 100, 60). A solid sheet
 * would be 200 on all three channels, a 0.45 fade 112/145/123, and no overlay at all 40/100/60, so
 * the three channels together pin the strength rather than merely the presence of a veil.
 */
const DARK_FADE = [136, 160, 144] as const;
/** Close enough to the expected composite for PNG rounding, far tighter than the 15 a wrong fade moves. */
const FADE_TOLERANCE = 6;
/** The middle of the image is the map: the header and legend sit at the top, the footer at the bottom. */
const MAP_BOX = { x0: 0.4, x1: 0.6, y0: 0.35, y1: 0.65 };

/** Tile responses are read by crossOrigin images, so the stub has to carry a CORS header. */
function tilePng(route: import('@playwright/test').Route, body: Buffer) {
  return route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body,
  });
}

/** Stub the base tiles and nowCOAST, then open the app on a loaded map. */
async function openMap(page: import('@playwright/test').Page, base: Buffer) {
  // CARTO shards across subdomains (`a.basemaps.cartocdn.com`), so the host cannot be anchored.
  await page.route('**cartocdn.com/**', (route) => tilePng(route, base));
  await page.route('**/tile.openstreetmap.org/**', (route) => tilePng(route, base));
  await page.route('**/nowcoast.noaa.gov/**', (route) => tilePng(route, CLOUD_PNG));

  await page.goto('/');
  await expect(page.locator('[data-wind-barb]').first()).toBeVisible();
}

/** Select the base, turn the clouds on, and wait for the cloud tiles to decode. */
async function showClouds(page: import('@playwright/test').Page, baseTestId: string) {
  await page.getByTestId('map-settings-button').click();
  await page.getByTestId(baseTestId).click();
  await page.getByTestId('satellite-clouds-toggle').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  const tiles = page.locator('.leaflet-cloud-pane img.leaflet-tile');
  await expect.poll(() => tiles.count()).toBeGreaterThan(0);
  await expect
    .poll(async () => tiles.evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length))
    .toBeGreaterThan(0);
}

/** Export through the real dialog and return the downloaded PNG as base64. */
async function exportPng(page: import('@playwright/test').Page): Promise<string> {
  await page.getByRole('button', { name: 'Export map image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download map image' });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await download;

  return readFile((await file.path())!, { encoding: 'base64' });
}

/** Median colour of a block of the image, in fractions of its width and height. */
async function medianColour(
  page: import('@playwright/test').Page,
  base64: string,
  box: { x0: number; x1: number; y0: number; y1: number },
) {
  return page.evaluate(
    async ({ url, box }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const x = Math.floor(canvas.width * box.x0);
      const y = Math.floor(canvas.height * box.y0);
      const width = Math.floor(canvas.width * (box.x1 - box.x0));
      const height = Math.floor(canvas.height * (box.y1 - box.y0));
      const { data } = context.getImageData(x, y, width, height);
      const median = (pick: (i: number) => number) => {
        const values: number[] = [];
        for (let i = 0; i < data.length; i += 4) values.push(pick(i));
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
      };
      return {
        width: canvas.width,
        height: canvas.height,
        rgb: [median((i) => data[i]), median((i) => data[i + 1]), median((i) => data[i + 2])] as const,
      };
    },
    { url: `data:image/png;base64,${base64}`, box },
  );
}

test('exports the clouds shading the light base instead of a solid grey sheet (SCRUM-499)', async ({ page }) => {
  await openMap(page, LIGHT_BASE_PNG);
  // OSM Light is the base the report came from: a fade there is invisible, so the layer multiplies.
  await showClouds(page, 'tile-layer-osm-standard');

  const layer = page.locator('.leaflet-cloud-pane .leaflet-layer');
  await expect(layer).toHaveClass(/cloud-tiles-multiply/);

  const png = await exportPng(page);
  const { width, height, rgb } = await medianColour(page, png, MAP_BOX);
  const [red, green, blue] = rgb;

  expect(width).toBeGreaterThan(800);
  expect(height).toBeGreaterThan(600);

  // The base map is under the overlay: its green tint survives, where a solid sheet would be neutral.
  expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeGreaterThan(20);
  // The overlay is on the image and is a treatment, not a hide: darker than the base, and clear of
  // the cloud's own grey, which both a full-strength sheet and an invisible fade would land on.
  expect(green).toBeLessThan(BASE_GREEN - 15);
  expect(green).toBeLessThan(CLOUD_GREY - 15);
});

test('exports the clouds fading over the CARTO dark base instead of hiding it (SCRUM-513)', async ({ page }) => {
  await openMap(page, DARK_BASE_PNG);
  // The dark base gets a fade: the grey sheet is a visible veil over it, so no multiply class.
  await showClouds(page, 'tile-layer-carto-dark');

  const layer = page.locator('.leaflet-cloud-pane .leaflet-layer');
  await expect(layer).not.toHaveClass(/cloud-tiles-multiply/);
  // Leaflet puts the fade on the layer container, which is exactly what the capture has to read.
  await expect.poll(() => layer.evaluate((element) => getComputedStyle(element).opacity)).toBe('0.6');

  const png = await exportPng(page);
  const { width, height, rgb } = await medianColour(page, png, MAP_BOX);
  const [red, green, blue] = rgb;

  expect(width).toBeGreaterThan(800);
  expect(height).toBeGreaterThan(600);

  // The dark map is under the overlay: still tinted, where a solid sheet would be neutral grey.
  expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeGreaterThan(15);
  // Each channel is the 0.6 source-over composite, not 0.45, not 1 and not 0.
  expect(Math.abs(red - DARK_FADE[0])).toBeLessThanOrEqual(FADE_TOLERANCE);
  expect(Math.abs(green - DARK_FADE[1])).toBeLessThanOrEqual(FADE_TOLERANCE);
  expect(Math.abs(blue - DARK_FADE[2])).toBeLessThanOrEqual(FADE_TOLERANCE);
});
