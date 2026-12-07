// `npm run lint`: code quality and security checks. Runs offline.
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      'dist/',
      'out-tsc/',
      'coverage/',
      '.angular/',
      '.claude/',
      'playwright-report/',
      'test-results/',
    ],
  },
  {
    files: ['**/*.ts', '**/*.mts', '**/*.mjs'],
    extends: [
      eslint.configs.recommended,
      sonarjs.configs.recommended,
      security.configs.recommended,
    ],
    rules: {
      // Flags every `list[index]`, and simple regexes; sonarjs/slow-regex judges regexes better.
      'security/detect-object-injection': 'off',
      'security/detect-unsafe-regex': 'off',
      // Style this code uses on purpose.
      'sonarjs/function-return-type': 'off',
      'sonarjs/no-nested-conditional': 'off',
      'sonarjs/redundant-type-aliases': 'off',
      // Unused variables are still errors: from @typescript-eslint/no-unused-vars (.ts) and no-unused-vars (.mjs).
      'sonarjs/no-unused-vars': 'off',
      // Worth a look, not worth failing.
      'sonarjs/cognitive-complexity': 'warn',
      'sonarjs/regex-complexity': 'warn',
    },
  },
  { files: ['**/*.mjs'], languageOptions: { globals: globals.node } },
  {
    files: ['**/*.ts', '**/*.mts'],
    extends: [tseslint.configs.recommended, angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    languageOptions: {
      // sonarjs needs the types for many of its rules.
      parserOptions: {
        projectService: { allowDefaultProject: ['vitest.config.mts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      // `{ [key]: _old, ...rest }` leaves a key out.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: {
      'sonarjs/no-fixed-wait-in-tests': 'warn',
      'sonarjs/no-trivial-assertions': 'off',
      'sonarjs/prefer-specific-assertions': 'warn',
      'sonarjs/public-static-readonly': 'off',
    },
  },
  {
    files: ['projects/**/*.html'],
    ignores: ['**/index.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },
);
