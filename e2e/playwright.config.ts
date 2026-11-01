import { defineConfig } from '@playwright/test';

// One run starts the whole stack (see support/global-setup.ts) and runs the API tests, then the browser tests.
// Workers are 1 because the tests share the seeded databases and change them (suspension, passwords).
export default defineConfig({
  testDir: './tests',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: '.run/report' }]],
  globalSetup: './support/global-setup.ts',
  globalTeardown: './support/global-teardown.ts',
  outputDir: '.run/results',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'api', testMatch: /api\/.*\.spec\.ts/ },
    {
      name: 'ui',
      testMatch: /ui\/.*\.spec\.ts/,
      use: { browserName: 'chromium', headless: true, baseURL: 'http://localhost:5173' },
    },
  ],
});
