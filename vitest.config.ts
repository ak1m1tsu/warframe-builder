import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/data/tests/**/*.test.ts',
      'packages/engine/tests/**/*.test.ts',
      'apps/app/tests/**/*.test.{ts,tsx}',
    ],
  },
});
