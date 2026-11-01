import { expect, test } from '@playwright/test';

// The patient site. The booking flow itself is covered by the API tests; here the public pages must load with real data.

const PATIENT = 'http://localhost:4000';

test.describe('patient site', () => {
  test('the home page loads without an error', async ({ page }) => {
    const response = await page.goto(`${PATIENT}/`, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('body')).not.toContainText('Application error');
  });

  test('the hospitals page lists the hospitals from the API', async ({ page }) => {
    const response = await page.goto(`${PATIENT}/hospitals`, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('body')).not.toContainText('Application error');
    await expect(page.getByText('Riverside Medical Center').first()).toBeVisible();
  });
});
