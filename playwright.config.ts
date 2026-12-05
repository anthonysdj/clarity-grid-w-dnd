import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the demo (`npm run e2e`). Playwright starts its own mock API (:3100) and demo (:4300), apart
 * from your `npm start` (:3000/:4200), so the settings you save by hand never affect the tests, and the tests
 * never touch them. Each test empties the test API's saved settings first (see grid.spec.ts).
 */
export const E2E_API = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: 'e2e',
  // One browser, one test at a time: the tests share the mock API's saved settings.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4300',
    viewport: { width: 1600, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Real scrollbars, as in a visible browser: hidden mode hides them by default, which hid an Actions column
    // bug that only shows when the rows' scrollbar takes room.
    launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } }],
  webServer: {
    command: 'npm start -- --port 4300 --proxy-config e2e/proxy.conf.json',
    env: { MOCK_API_PORT: '3100' },
    url: 'http://localhost:4300',
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
  },
});
