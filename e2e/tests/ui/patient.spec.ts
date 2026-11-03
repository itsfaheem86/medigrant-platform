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

  test('a doctor with a fee shows it, and offers to pay at the hospital when cards are off', async ({ page }) => {
    const doctors = (await (await fetch('http://localhost:3001/api/patient/doctors')).json()) as { slug: string; displayName: string }[];
    const lee = doctors.find((d) => d.displayName === 'Dr. Daniel Lee');
    expect(lee).toBeTruthy();
    await page.goto(`${PATIENT}/doctors/${lee!.slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Consultation fee')).toBeVisible();
    await expect(page.getByText('$40.00').first()).toBeVisible();
    await expect(page.getByText('Pay at the hospital')).toBeVisible();
    await expect(page.getByText('Pay now by card')).toHaveCount(0);
  });
});
