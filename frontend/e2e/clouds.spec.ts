import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/**
 * The satellite clouds in the exported image (SCRUM-499, SCRUM-508).
 *
 * Two defects reached `main` while the jsdom tests passed, because jsdom has no tiles, no real
 * screenshot and no canvas: the layer faded at 0.45 over a light base, where an opaque light-grey
 * sheet changes nothing the eye can see, and the capture drew every tile at full opacity, so the
 * clouds landed solid on the exported image and hid the base map. This spec is the guard: it stubs
 * nowCOAST and the base tiles with known flat colours, exports a real PNG through the real dialog,
 * and reads that PNG back.
 *
 * The colours are chosen so each defect is a different failure. The base is green (150, 200, 160) and
 * the cloud sheet is light grey (200, 200, 200), on the green channel equal to the base's, so a fade
 * leaves the channel untouched. A correct light-base export multiplies (`CLOUD_MULTIPLY_CLASS`), which
 * darkens every channel: green drops to about 165. A solid cloud sheet would be neutral 200 on all
 * three; a fade at 0.45 would leave 200 on green. Both fail the assertions below.
 */

/** A 1x1 solid PNG; the browser stretches it over the 256 px tile, so the map is one flat colour. */
const SOLID_PNG = (base64: string) => Buffer.from(base64, 'base64');
/** rgb(150, 200, 160): the stubbed OSM Light tile. */
const BASE_PNG = SOLID_PNG(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mOYdmIBAAP2Af/kOJZRAAAAAElFTkSuQmCC',
);
/** rgb(200, 200, 200): the stubbed nowCOAST answer, the shape of the real sheet. */
const CLOUD_PNG = SOLID_PNG(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mM4ceIEAAS0Alko01LsAAAAAElFTkSuQmCC',
);
const BASE_GREEN = 200;
const CLOUD_GREY = 200;

/** Tile responses are read by crossOrigin images, so the stub has to carry a CORS header. */
function tilePng(route: import('@playwright/test').Route, body: Buffer) {
  return route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body,
  });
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

test('exports the clouds shading the base map instead of a solid grey sheet (SCRUM-499)', async ({ page }) => {
  await page.route('**/tile.openstreetmap.org/**', (route) => tilePng(route, BASE_PNG));
  await page.route('**/nowcoast.noaa.gov/**', (route) => tilePng(route, CLOUD_PNG));

  await page.goto('/');
  await expect(page.locator('[data-wind-barb]').first()).toBeVisible();

  // OSM Light is the base the report came from: a fade there is invisible, so the layer multiplies.
  await page.getByTestId('map-settings-button').click();
  await page.getByTestId('tile-layer-osm-standard').click();
  await page.getByTestId('satellite-clouds-toggle').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  const layer = page.locator('.leaflet-cloud-pane .leaflet-layer');
  await expect(layer).toHaveClass(/cloud-tiles-multiply/);
  const tiles = page.locator('.leaflet-cloud-pane img.leaflet-tile');
  await expect.poll(() => tiles.count()).toBeGreaterThan(0);
  await expect
    .poll(async () => tiles.evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length))
    .toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Export map image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download map image' });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await download;

  const png = await readFile((await file.path())!, { encoding: 'base64' });
  // The middle of the image is the map: the header and legend sit at the top, the footer at the bottom.
  const { width, height, rgb } = await medianColour(page, png, { x0: 0.4, x1: 0.6, y0: 0.35, y1: 0.65 });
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
