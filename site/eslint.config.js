import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import logicalOnly from './eslint-rules/logical-only.js';

export default tseslint.config(
  { ignores: ['public', 'dist', '.cache', 'node_modules', 'src/engines/node_modules', '**/.dist', 'test-results', 'playwright-report', 'tests/__screenshots__'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks, atlas: { rules: { 'logical-only': logicalOnly } } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'atlas/logical-only': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**', 'eslint-rules/**', 'tests/**', 'src/engines/scripts/**'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The e2e runner is a Node script whose page.evaluate callbacks run in the browser.
    files: ['src/engines/e2e/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Engine workers run in a Web Worker scope (self, fetch, performance), not in the page.
    files: ['src/engines/workers/**'],
    languageOptions: { globals: { ...globals.worker } },
  },
);
