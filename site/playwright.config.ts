import { defineConfig } from '@playwright/test';

/*
  End-to-end checks run against the production build served by `vite preview`, which sends the same
  security headers as Vercel (see vercel.json). Build first: `npm run build`.
  Visual baselines are one set for all platforms; they are rendered with system fallback fonts
  (Google Fonts is blocked in the tests) so they do not depend on the network.
*/
export default defineConfig({
  testDir: './tests',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'he-IL',
    reducedMotion: 'reduce',
    trace: 'off',
  },
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  webServer: {
    command: 'npm run preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
