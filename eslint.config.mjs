// ESLint flat config for the VaultClip app (Electron main + React renderer) and the MV3 extension.
// It lives at the repo root so it covers both app/ and extension/; the packages are installed in
// app/node_modules, so they are loaded from there. Run with `npm run lint` (root or app).
// Kept deliberately small: catch real bugs (hooks rules, undefined globals, unused code).
// Formatting is not linted.
import { createRequire } from 'node:module';

const require = createRequire(new URL('./app/package.json', import.meta.url));
const js = require('@eslint/js');
const tseslint = require('typescript-eslint');
const reactHooks = require('eslint-plugin-react-hooks');
const globals = require('globals');

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      'app/dist/**',
      'app/dist-electron/**',
      'app/release/**',
      'app/build/**',
      'app/electron/iconData.ts',
      'site/public/**',
      'mobile/**/build/**',
      '.claude/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['app/electron/**/*.ts', 'app/shared/**/*.ts', 'app/scripts/**', 'app/tests/**', 'app/e2e/**', 'app/*.config.ts', 'tools/**', 'site/**/*.mjs', 'mobile/e2e/**', '*.mjs'],
    languageOptions: { globals: { ...globals.node } }
  },
  {
    // Functions handed to a page through CDP run there, not in Node.
    files: ['app/e2e/**/*.mjs', 'mobile/e2e/**'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly' } }
  },
  {
    files: ['site/src/site.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser } }
  },
  {
    files: ['app/src/**/*.{ts,tsx}', 'app/phone/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  {
    files: ['extension/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...globals.webextensions } }
  },
  {
    files: ['**/*.{cjs,js}'],
    rules: { '@typescript-eslint/no-require-imports': 'off' }
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }
      ],
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  }
);
