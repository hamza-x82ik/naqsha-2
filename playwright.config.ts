import { defineConfig, devices } from '@playwright/test';

// Uses the Chrome and Edge already installed on this computer (no browser download).
// NAQSHA_URL lets the visual test run against another copy of the app; see tests/README.md.
const otherCopy = process.env.NAQSHA_URL;

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'test-results',
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  timeout: 45_000,
  reporter: [['list']],
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  use: { baseURL: otherCopy ?? 'http://localhost:4173', channel: 'chrome', viewport: { width: 1280, height: 800 } },
  projects: [
    { name: 'chrome', testIgnore: /phone/ },
    { name: 'android', testMatch: /phone/, use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'edge', testMatch: /smoke/, use: { channel: 'msedge' } }
  ],
  webServer: otherCopy ? undefined : { command: 'npx vite preview', url: 'http://localhost:4173', reuseExistingServer: false }
});
