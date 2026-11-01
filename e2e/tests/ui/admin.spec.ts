import { expect, Page, test } from '@playwright/test';

// The admin app in a real browser, against the whole stack. Every page loads its data from the API or the payments service.
// Tests that would call Stripe are skipped: the payments service in this run has no Stripe key, so those paths cannot work.

const ADMIN = { email: 'admin@riverside.test', password: 'Demo-Pass-123' };
const OWNER = { email: 'owner@medigrant.test', password: 'Demo-Pass-123' };

async function signIn(page: Page, email: string, password: string, { expectSuccess = true } = {}): Promise<void> {
  await page.goto('/login');
  await page.getByPlaceholder('you@hospital.com').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // A successful sign-in leaves the login page. A refused one (for example a suspended hospital) stays on it.
  if (expectSuccess) await expect(page).not.toHaveURL(/\/login/);
}

test.describe('hospital admin', () => {
  test('signs in and lands on the dashboard', async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('the billing page shows the plan from the API and the renewal from payments', async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    const subscription = page.waitForResponse((r) => r.url().includes('/api/payments/hospital/subscription') && r.status() === 200);
    await page.goto('/billing');
    await subscription;
    await expect(page.getByText('Current plan')).toBeVisible();
    await expect(page.getByText('Pro', { exact: true })).toBeVisible();
    await expect(page.getByText(/^active$/i).first()).toBeVisible();
  });

  test('the payment history lists the invoices from the payments service', async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    const payments = page.waitForResponse((r) => r.url().includes('/api/payments/hospital/payments') && r.status() === 200);
    await page.goto('/billing?tab=payments');
    await payments;
    await expect(page.getByText('Payment history', { exact: true })).toBeVisible();
    await expect(page.getByText('in_e2e_1')).toBeVisible();
    await expect(page.getByText('$34.00').first()).toBeVisible();
  });

  test('a removed session is sent to sign in again', async ({ page, context }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await context.clearCookies();
    await page.goto('/billing');
    // With no session, the app shows the sign-in form in place of the page. The address does not change.
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Billing' })).toHaveCount(0);
  });

  test.skip('downloads a receipt', async () => {
    // Calls Stripe for the invoice PDF. Skipped until the Stripe key is confirmed to be in test mode.
  });

  test.skip('cancels and resumes the subscription', async () => {
    // Changes the subscription at Stripe. Skipped until the Stripe key is confirmed to be in test mode.
  });

  test.skip('opens the card update page', async () => {
    // Creates a Stripe billing portal session. Skipped until the Stripe key is confirmed to be in test mode.
  });

  test.skip('signs up for Pro', async () => {
    // Creates a Stripe checkout session and a pending hospital. Skipped until the Stripe key is confirmed to be in test mode.
  });
});

test.describe('platform owner', () => {
  test('the hospitals page shows each hospital and its last payment', async ({ page }) => {
    await signIn(page, OWNER.email, OWNER.password);
    const latest = page.waitForResponse((r) => r.url().includes('/api/payments/platform/payments/latest') && r.status() === 200);
    await page.goto('/platform');
    await latest;
    const riverside = page.getByRole('row', { name: /Riverside Medical Center/ });
    await expect(riverside).toBeVisible();
    await expect(riverside.getByText('$34.00')).toBeVisible();
  });

  test('the payments page shows revenue and the latest invoices across hospitals', async ({ page }) => {
    await signIn(page, OWNER.email, OWNER.password);
    await page.goto('/platform/payments');
    await expect(page.getByText('Monthly recurring revenue')).toBeVisible();
    await expect(page.getByRole('row', { name: /Riverside Medical Center/ }).first()).toBeVisible();
  });

  test('the webhook events page loads', async ({ page }) => {
    await signIn(page, OWNER.email, OWNER.password);
    await page.goto('/platform/webhooks');
    await expect(page.getByRole('heading', { name: 'Webhook events' })).toBeVisible();
  });

  test('suspending a hospital blocks its admin, and activating it lets them back in', async ({ page, browser }) => {
    try {
      await signIn(page, OWNER.email, OWNER.password);
      await page.goto('/platform');
      const riverside = page.getByRole('row', { name: /Riverside Medical Center/ });
      await riverside.getByRole('button', { name: 'Suspend' }).click();
      await expect(riverside.getByText(/^suspended$/i)).toBeVisible();

      // The admin signs in from a fresh browser, so the owner's session is not reused.
      const admin = await browser.newContext();
      const adminPage = await admin.newPage();
      await signIn(adminPage, ADMIN.email, ADMIN.password, { expectSuccess: false });
      await expect(adminPage.getByText('This hospital has been suspended')).toBeVisible();
      await admin.close();

      await riverside.getByRole('button', { name: 'Activate' }).click();
      await expect(riverside.getByText(/^active$/i)).toBeVisible();

      const again = await browser.newContext();
      const againPage = await again.newPage();
      await signIn(againPage, ADMIN.email, ADMIN.password);
      await expect(againPage.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
      await again.close();
    } finally {
      // Never leave the hospital suspended: the patient site tests that run next need it listed.
      await reactivateRiverside();
    }
  });
});

// Puts Riverside back to active through the API. Used after the suspension test, whether or not it passed.
async function reactivateRiverside(): Promise<void> {
  const api = 'http://localhost:3001/api';
  const login = await fetch(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(OWNER),
  });
  const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const hospitals = (await (await fetch(`${api}/platform/hospitals`, { headers: { Cookie: cookie } })).json()) as {
    id: string;
    slug: string;
    status: string;
  }[];
  const riverside = hospitals.find((h) => h.slug === 'riverside-medical');
  if (riverside && riverside.status !== 'active') {
    await fetch(`${api}/platform/hospitals/${riverside.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status: 'active' }),
    });
  }
}
