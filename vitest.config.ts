import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (pkg: string): string => fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Point workspace packages at their TypeScript source, so tests need no build step.
    alias: {
      '@cloudlinks/shot-format': src('shot-format'),
      '@cloudlinks/bridge': src('bridge'),
      '@cloudlinks/simulator': src('simulator'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    testTimeout: 10_000,
  },
});
