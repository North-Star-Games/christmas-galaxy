import { defineConfig, devices } from '@playwright/test';

// End-to-end smoke tests run against the production build (dist/), served by
// `vite preview`, so they check exactly the single file that gets deployed.
// Set PW_CHROMIUM_PATH to use a preinstalled Chromium instead of Playwright's own.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } },
    // iPad-sized touch screen, emulated in Chromium (S plays on an iPad)
    {
      name: 'tablet',
      use: {
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
        launchOptions: { executablePath },
      },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
