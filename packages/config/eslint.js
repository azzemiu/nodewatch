import js from '@eslint/js';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const JS_FILES = '**/*.{js,mjs,cjs}';
const TS_FILES = '**/*.{ts,tsx,mts,cts}';
const ALL_FILES = '**/*.{js,mjs,cjs,jsx,ts,tsx,mts,cts}';

const COMMON_RESTRICTIONS = [
  {
    group: ['@nodewatch/*/src', '@nodewatch/*/src/**'],
    message: 'Import the public entry point of the package instead of its source files.',
  },
  {
    regex: '^(\\.\\./)+((apps|packages)|(api|web|worker)/(src|dist|test))/',
    message: 'Import other workspaces by their @nodewatch package name.',
  },
  {
    group: ['@nodewatch/web', '@nodewatch/api', '@nodewatch/worker'],
    message: 'Applications are entry points and must not be imported.',
  },
];

/**
 * Flat config replaces rule options instead of merging them, so each workspace
 * has to repeat the common restrictions next to its own.
 *
 * @param {string} workspace
 * @param {string[]} group
 * @param {string} message
 * @returns {import('eslint').Linter.Config}
 */
function boundary(workspace, group, message) {
  return {
    files: [`${workspace}/${ALL_FILES}`],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [...COMMON_RESTRICTIONS, { group, message }] },
      ],
    },
  };
}

/**
 * Builds the ESLint configuration for the whole monorepo.
 *
 * @param {{ rootDir: string }} options Absolute path of the repository root.
 */
export function createConfig({ rootDir }) {
  return defineConfig(
    globalIgnores([
      '**/dist/',
      '**/build/',
      '**/coverage/',
      '**/test-results/',
      '**/playwright-report/',
      '**/generated/',
      '**/.venv/',
    ]),
    js.configs.recommended,
    {
      files: [JS_FILES],
      languageOptions: { globals: globals.node },
    },
    {
      files: [TS_FILES],
      extends: [tseslint.configs.recommendedTypeChecked],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir: rootDir },
      },
      rules: {
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        // The test runner handles the promises that these functions return.
        '@typescript-eslint/no-floating-promises': [
          'error',
          {
            allowForKnownSafeCalls: [
              { from: 'package', package: 'node:test', name: ['describe', 'suite', 'test', 'it'] },
            ],
          },
        ],
      },
    },
    {
      files: ['apps/web/**/*.{ts,tsx}'],
      extends: [reactHooks.configs.flat['recommended-latest']],
    },
    {
      // Served as they are, without a build step.
      files: ['apps/web/public/**/*.js'],
      languageOptions: { globals: globals.browser, sourceType: 'script' },
    },
    {
      files: [ALL_FILES],
      rules: {
        eqeqeq: 'error',
        'no-restricted-imports': ['error', { patterns: COMMON_RESTRICTIONS }],
      },
    },
    boundary(
      'apps/web',
      [
        '@nodewatch/db',
        '@nodewatch/db/**',
        '@prisma/**',
        '@nestjs/**',
        'node:*',
        'pg',
        'express',
        'dotenv',
        'argon2',
        'nodemailer',
      ],
      'The web application reaches server data through the API only.',
    ),
    ...['apps/api', 'apps/worker', 'tests/browser'].map((workspace) =>
      boundary(
        workspace,
        ['@prisma/**', 'pg'],
        'Prisma and the PostgreSQL driver are internal to @nodewatch/db.',
      ),
    ),
    boundary(
      'packages/domain',
      ['@nodewatch/db', '@nodewatch/db/**', '@prisma/**', '@nestjs/**', 'react', 'react-dom'],
      'Domain rules must stay independent of frameworks and persistence.',
    ),
    boundary(
      'packages/shared',
      ['@nodewatch/**', '@prisma/**', '@nestjs/**', 'react', 'react-dom', 'node:*'],
      'Shared contracts must run in the browser and on the server.',
    ),
  );
}
