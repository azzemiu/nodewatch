import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env['CI']);

// Playwright would add the content of the page to a failure, including passwords in fields.
process.env['PLAYWRIGHT_NO_COPY_PROMPT'] = '1';

export default defineConfig({
  testDir: 'tests',
  globalSetup: './environment/setup.ts',
  fullyParallel: true,
  // Each worker runs a browser, and hashing passwords is slow on purpose.
  workers: isCI ? 2 : 3,
  forbidOnly: isCI,
  // A test that fails sometimes has a cause. Find it instead of trying again.
  retries: 0,
  reporter: isCI ? [['github'], ['list']] : 'list',
  // Opening a window of Firefox can take several seconds. Single steps have shorter limits.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    // Traces, videos and screenshots can contain passwords and the links of emails.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
});
