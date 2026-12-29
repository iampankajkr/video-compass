import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    // Typing in a simulated page is slow on a busy computer.
    testTimeout: 20_000,
    environment: 'jsdom',
    exclude: ['tests/e2e/**', 'tests/live/**', 'node_modules/**', '.output/**'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
    clearMocks: true,
  },
});
