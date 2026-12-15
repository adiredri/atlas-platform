import { defineConfig } from 'vitest/config';

// Standalone config so `npm test` works inside this directory. The site's own Vitest config
// picks the same files up when it runs from site/.
export default defineConfig({
  test: {
    include: ['**/*.test.ts', '../platform/tutor/**/*.test.ts'],
    exclude: ['node_modules/**', 'e2e/.dist/**'],
    environment: 'node',
  },
});
