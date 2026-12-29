import { defineConfig } from '@playwright/test';

// The panel runs in a background tab here, where Chrome is slow to react on a busy computer.
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: 'test-results/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  reporter: process.env.CI ? 'github' : 'line',
  use: { trace: 'retain-on-failure', actionTimeout: 20_000 },
});
