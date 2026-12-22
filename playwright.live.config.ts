import { defineConfig } from '@playwright/test';

// Runs against the real YouTube site, so it is a release check and not part of CI.
export default defineConfig({
  testDir: './tests/live',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
});
