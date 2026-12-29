import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';
import ts from 'typescript';
import { createConfig } from './eslint.js';

const rootDir = join(import.meta.dirname, '../..');

/**
 * Type-checks one in-memory file with a preset and returns the diagnostic codes.
 *
 * @param {string} preset
 * @param {string} source
 */
function diagnose(preset, source) {
  const configPath = join(import.meta.dirname, 'tsconfig', `${preset}.json`);
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  assert.equal(error, undefined);

  const fileName = join(import.meta.dirname, 'virtual.ts').replaceAll('\\', '/');
  // Naming a file keeps the parser from collecting unrelated inputs from disk.
  const { options, errors } = ts.parseJsonConfigFileContent(
    { ...config, files: [fileName] },
    ts.sys,
    join(import.meta.dirname, 'tsconfig'),
  );
  assert.deepEqual(errors, []);

  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (path) => path === fileName || fileExists(path);
  host.readFile = (path) => (path === fileName ? source : readFile(path));
  host.getSourceFile = (path, languageVersion, ...rest) =>
    path === fileName
      ? ts.createSourceFile(path, source, languageVersion)
      : getSourceFile(path, languageVersion, ...rest);

  const program = ts.createProgram([fileName], options, host);
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => diagnostic.code);
}

for (const preset of ['base', 'node', 'nest', 'react']) {
  test(`the ${preset} preset is strict`, () => {
    assert.deepEqual(diagnose(preset, 'export const n: number = 1;'), []);
    // TS7006: implicit any. TS2322: undefined from an unchecked index access.
    assert.deepEqual(diagnose(preset, 'export const f = (x) => x;'), [7006]);
    assert.deepEqual(diagnose(preset, 'export const f = (xs: string[]): string => xs[0];'), [2322]);
  });
}

test('only the react preset exposes browser globals', () => {
  const source = 'export const title: string = document.title;';
  assert.deepEqual(diagnose('react', source), []);
  assert.deepEqual(diagnose('node', source), [2584]);
});

test('the nest preset supports parameter decorators used for injection', () => {
  const source = `
    declare const Inject: () => ParameterDecorator;
    export class Service {
      constructor(@Inject() readonly names: Map<string, string>) {}
    }
  `;
  assert.deepEqual(diagnose('nest', source), []);
  assert.notDeepEqual(diagnose('node', source), []);
});

test('the rules of React Hooks apply to the web application only', async () => {
  const eslint = new ESLint({
    cwd: rootDir,
    overrideConfigFile: true,
    baseConfig: createConfig({ rootDir }),
  });
  /** @param {string} filePath */
  const rulesOf = async (filePath) => {
    const config = await eslint.calculateConfigForFile(join(rootDir, filePath));
    return Object.keys(config?.rules ?? {});
  };
  assert.ok((await rulesOf('apps/web/src/main.tsx')).includes('react-hooks/rules-of-hooks'));
  assert.ok(!(await rulesOf('apps/api/src/main.ts')).includes('react-hooks/rules-of-hooks'));
});

/**
 * Reports whether an import is rejected for a file at the given repository path.
 *
 * @param {string} filePath
 * @param {string} specifier
 */
async function isRestricted(filePath, specifier) {
  const eslint = new ESLint({
    cwd: rootDir,
    overrideConfigFile: true,
    baseConfig: createConfig({ rootDir }),
  });
  const [result] = await eslint.lintText(`import '${specifier}';\n`, {
    filePath: join(rootDir, filePath),
  });
  assert.ok(result);
  assert.equal(result.fatalErrorCount, 0);
  return result.messages.some(({ ruleId }) => ruleId === 'no-restricted-imports');
}

test('workspace import boundaries are enforced', async () => {
  /** @type {[string, string, boolean][]} */
  const cases = [
    ['apps/web/src/main.js', '@nodewatch/db', true],
    ['apps/web/src/main.js', '@nodewatch/shared', false],
    ['apps/web/src/main.js', '@nodewatch/domain', false],
    ['apps/web/src/main.js', '@nodewatch/api', true],
    ['apps/web/src/main.js', '@nestjs/common', true],
    ['apps/web/src/main.js', '@prisma/client', true],
    ['apps/web/src/main.js', 'node:fs', true],
    ['apps/web/src/main.js', '../../api/src/app.js', true],
    ['apps/api/src/main.js', '@nodewatch/db', false],
    ['apps/api/src/main.js', '@nodewatch/domain', false],
    ['apps/api/src/main.js', '@prisma/client', true],
    ['apps/worker/src/main.js', 'pg', true],
    ['apps/api/src/main.js', '@nodewatch/domain/src/rules.js', true],
    ['apps/api/src/main.js', '../../../packages/domain/rules.js', true],
    ['apps/worker/src/main.js', '@nodewatch/api', true],
    ['packages/domain/src/index.js', '@nestjs/common', true],
    ['packages/domain/src/index.js', '@nodewatch/shared', false],
    ['packages/shared/src/index.js', '@nodewatch/domain', true],
  ];
  for (const [file, specifier, expected] of cases) {
    assert.equal(await isRestricted(file, specifier), expected, `${file} -> ${specifier}`);
  }
});

test('the layers of the web application are enforced', async () => {
  /** @type {[string, string, boolean][]} */
  const cases = [
    ['lib/api/api.js', '@/lib/env', false],
    ['lib/api/api.js', '@/components/ui/button', true],
    ['components/shared/notice.js', '@/features/theme/density', true],
    ['features/members/member-table.js', '@/components/ui/button', false],
    ['features/members/member-table.js', './use-members', false],
    ['features/members/member-table.js', '@/features/invitations/invite-dialog', true],
    ['features/members/member-table.js', '../../features/invitations/invite-dialog', true],
    ['features/members/member-table.js', '@/pages/members-page', true],
    ['features/landing/board/team-board.js', '../demo/parts', false],
    ['layouts/public-layout.js', '@/features/theme/theme-switch', false],
    ['layouts/public-layout.js', '@/pages/landing-page', true],
    ['pages/members-page.js', '@/features/members/members-view', false],
    ['pages/members-page.js', '@/dev/concepts/concepts-page', true],
    ['pages/members-page.js', '@nodewatch/db', true],
    ['pages/members-page.js', '@nodewatch/domain', false],
    ['pages/members-page.test.js', '@/app/router/routes', false],
  ];
  for (const [file, specifier, expected] of cases) {
    const path = `apps/web/src/${file}`;
    assert.equal(await isRestricted(path, specifier), expected, `${path} -> ${specifier}`);
  }
});
