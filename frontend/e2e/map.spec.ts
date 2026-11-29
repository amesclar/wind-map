import { expect, test } from '@playwright/test';

/**
 * The map itself (SCRUM-352). Nothing here can pass under jsdom: these barbs are real Leaflet
 * markers on a real map, and the legend is drawn beside them.
 */

test('renders wind barbs and the colour legend', async ({ page }) => {
  await page.goto('/');
  // The legend belongs to the colour gradient, so it is switched on first.
  await page.getByTestId('map-settings-button').click();
  await page.getByTestId('wind-color-overlay-toggle').click();
  await page.getByRole('button', { name: 'Close map settings' }).click();

  // The grid arrives from the API and lands as DOM markers, not a mocked component.
  await expect(page.locator('[data-wind-barb]').first()).toBeVisible();
  expect(await page.locator('[data-wind-barb]').count()).toBeGreaterThan(5);
  await expect(page.getByTestId('wind-color-legend')).toBeVisible();
  await expect(page.getByTestId('map-canvas')).toBeVisible();
});

test('stepping the forecast hour redraws the barbs (SCRUM-115)', async ({ page }) => {
  await page.goto('/');
  const firstBarb = page.locator('[data-wind-barb]').first();
  await expect(firstBarb).toBeVisible();

  const label = page.getByTestId('forecast-time-label');
  const beforeLabel = await label.textContent();
  const beforeBarb = await firstBarb.innerHTML();

  await page.getByRole('button', { name: 'Next hour' }).click();

  await expect(label).not.toHaveText(beforeLabel ?? '');
  await expect
    .poll(async () => page.locator('[data-wind-barb]').first().innerHTML())
    .not.toBe(beforeBarb);
});
