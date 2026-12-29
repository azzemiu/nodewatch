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

const WEB_SERVER_CODE = {
  group: [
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
  message: 'The web application reaches server data through the API only.',
};

/** From the lowest layer to the highest. Each may import the ones before it. */
const WEB_LAYERS = ['lib', 'components', 'features', 'layouts', 'pages', 'app'];

/**
 * Inside the web application, imports lead only to lower layers, and features do not know each
 * other. Tests put several layers together, so they are free.
 *
 * @returns {import('eslint').Linter.Config[]}
 */
function webLayers() {
  const development = {
    group: ['@/dev', '@/dev/**'],
    message: 'Development pages are not a part of the application.',
  };
  /** @param {string[]} layers */
  const above = (layers) => ({
    group: layers.flatMap((layer) => [`@/${layer}`, `@/${layer}/**`]),
    message: 'Import only from lower layers: lib, components, features, layouts, pages, app.',
  });
  /** @param {string} files @param {object[]} patterns */
  const layer = (files, patterns) => ({
    files: [files],
    ignores: ['**/*.test.{js,ts,tsx}', '**/test-page.tsx'],
    rules: {
      'no-restricted-imports': /** @type {import('eslint').Linter.RuleEntry} */ ([
        'error',
        { patterns: [...COMMON_RESTRICTIONS, WEB_SERVER_CODE, ...patterns] },
      ]),
    },
  });
  return WEB_LAYERS.flatMap((name, index) => {
    const files = `apps/web/src/${name}/**/*.{js,ts,tsx}`;
    // The route table loads the development pages, which builds remove.
    if (name === 'app') return [];
    const higher = above(WEB_LAYERS.slice(index + 1));
    if (name !== 'features') return [layer(files, [development, higher])];
    const sibling = {
      regex: '^(@/features/|(\\.\\./){2,}(?!lib/|components/))',
      message: 'Features do not import each other. Put them together in a page or layout.',
    };
    return [layer(files, [development, higher, sibling])];
  });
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
    boundary('apps/web', WEB_SERVER_CODE.group, WEB_SERVER_CODE.message),
    ...webLayers(),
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
