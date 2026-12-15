import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import logicalOnly from './eslint-rules/logical-only.js';

export default tseslint.config(
  { ignores: ['public', 'dist', 'node_modules', 'test-results', 'playwright-report', 'tests/__screenshots__'] },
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
    // the engines mix Node build scripts, browser code and Web Workers
    files: ['src/engines/**/*.{js,mjs,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...globals.worker } },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**', 'eslint-rules/**', 'tests/**'],
    languageOptions: { globals: { ...globals.node } },
  },
);
