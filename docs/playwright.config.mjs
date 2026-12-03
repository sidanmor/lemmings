import { defineConfig } from '@playwright/test';
import { BASE } from '../scripts/docs-site-location.mjs';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: `http://localhost:4321${BASE}`,
    browserName: 'chromium',
    headless: true,
  },
});
