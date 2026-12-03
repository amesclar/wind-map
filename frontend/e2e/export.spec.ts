import { expect, test } from '@playwright/test';

/**
 * The export path (SCRUM-352): assembled by modern-screenshot in a real engine and downloaded by
 * the browser. The tiles come from the stub-backed app; what the tests pin is the file name
 * convention and the bases that refuse an export instead of trying.
 */

/** The navbar's settings button, whose accessible name is its tooltip (SCRUM-322, SCRUM-326). */
const settingsButton = (page: import('@playwright/test').Page) =>
  page.getByTestId('map-settings-button');

test('exports a PNG named after the model and hour', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-wind-barb]').first()).toBeVisible();

  await page.getByRole('button', { name: 'Export map image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download map image' });
  await expect(dialog).toBeVisible();

  // The name is `model_YYYY-MM-DD_HHMM<tz>.png` (SCRUM-116): the model, then the selected hour.
  const fileName = await page.getByTestId('export-file-name').inputValue();
  expect(fileName).toMatch(/^best_match_\d{4}-\d{2}-\d{2}_\d{4}.+\.png$/);

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();

  expect((await download).suggestedFilename()).toBe(fileName);
});

test('refuses the range export on the OpenStreetMap bases (SCRUM-333)', async ({ page }) => {
  await page.goto('/');
  await settingsButton(page).click();
  await page.getByTestId('tile-layer-osm-dark').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  await page.getByRole('button', { name: 'Export map image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download map image' });

  const range = dialog.getByRole('radio', { name: /range/i });
  await expect(range).toBeDisabled();
  await expect(range).toHaveAttribute('title', /Time-lapsed exports not supported on the OpenStreetMap/);
});

test('exports the current view on the Esri Satellite base (SCRUM-497)', async ({ page }) => {
  await page.goto('/');
  await settingsButton(page).click();
  await page.getByTestId('tile-layer-esri-satellite').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  await page.getByRole('button', { name: 'Export map image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download map image' });
  await expect(dialog).toBeVisible();

  // Esri's imagery may be captured, so the range mode is offered and a PNG downloads.
  await expect(dialog.getByRole('radio', { name: /range/i })).toBeEnabled();

  const fileName = await page.getByTestId('export-file-name').inputValue();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();

  expect((await download).suggestedFilename()).toBe(fileName);
});

test('disables the export on Google Satellite (SCRUM-311)', async ({ page }) => {
  // The server decides whether the layer is offered; this test turns it on for one page load.
  await page.route('**/api/config', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ carto_api_key: '', feedback_enabled: true, google_satellite_enabled: true }),
    }),
  );

  await page.goto('/');
  await settingsButton(page).click();
  await page.getByTestId('tile-layer-google-satellite').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  // The trigger itself is disabled and says why, so the dialog cannot even be opened (SCRUM-311).
  const trigger = page.getByRole('button', { name: /Export is disabled on Google Maps/ });
  await expect(trigger).toBeDisabled();
  await expect(trigger).toHaveAttribute('title', /Export is disabled on Google Maps/);
});
