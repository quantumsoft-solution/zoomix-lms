import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';
import security from 'eslint-plugin-security';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

// Physical-direction utilities are forbidden (RTL-first): use ms/me/ps/pe/start/end.
const PHYSICAL = /(^|\s|:)-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|text-left|text-right|float-left|float-right)-/;

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts', 'src/generated/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  // docs/12 §8: eslint-plugin-security on server code (SAST alongside Semgrep)
  { files: ['src/server/**/*.ts', 'src/app/**/route.ts', 'src/app/**/*actions.ts'], ...security.configs.recommended },
  {
    files: ['src/server/**/*.ts', 'src/app/**/route.ts', 'src/app/**/*actions.ts'],
    rules: {
      // D59: obj[key] with typed/enum keys everywhere; prototype-pollution sinks are covered by Semgrep + zod-stripped input
      'security/detect-object-injection': 'off',
      'security/detect-unsafe-regex': 'error',
      'security/detect-non-literal-regexp': 'error',
      'security/detect-non-literal-fs-filename': 'error',
      'security/detect-eval-with-expression': 'error',
      'security/detect-child-process': 'error',
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='className'] Literal[value=${PHYSICAL}]`,
          message: 'Use logical utilities (ms/me/ps/pe/start/end/text-start/text-end) — RTL first.',
        },
      ],
    },
  },
  {
    files: ['src/app/**/*.tsx', 'src/components/**/*.tsx'],
    ignores: ['src/app/**/dev/**'],
    rules: {
      // No hard-coded copy in JSX: every string goes through next-intl.
      'react/jsx-no-literals': ['error', { noStrings: true, ignoreProps: true, allowedStrings: ['·', '—', '/', '%', '+', '×', ':', '-', '•', '(', ')', '|', 'Z', 'EN', 'ع', '…', '*', '404', '+20', '↔', '→', '←', '–', '.'] }],
    },
  },
];

export default config;
