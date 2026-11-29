import { expect, test } from '@playwright/test';

/**
 * The quota path (SCRUM-170, SCRUM-352). Open-Meteo's 503 is turned into a warning the user can
 * dismiss; the route is answered with the API's own error body so the client parses a real
 * response instead of a stubbed function's return value.
 */

test('shows a dismissible warning when Open-Meteo is out of quota', async ({ page }) => {
  await page.route('**/api/weather/grid*', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: {
          code: 'open_meteo_quota_exhausted',
          message: 'Open-Meteo request limit reached',
          reset_at: '2027-01-01T00:00:00+00:00',
        },
      }),
    }),
  );

  await page.goto('/');

  const warning = page.getByTestId('quota-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('Wind data temporarily unavailable');

  await warning.getByRole('button', { name: 'Done' }).click();
  await expect(warning).toBeHidden();
});
