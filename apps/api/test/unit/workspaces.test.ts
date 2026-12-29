import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Controller, Delete, Get, type Type } from '@nestjs/common';
import { AppModule } from '../../src/app.module.js';
import { ApiException } from '../../src/common/errors/api-exception.js';
import { RequestValidationPipe } from '../../src/common/validation/request-validation.pipe.js';
import { Public } from '../../src/modules/auth/decorators/public.decorator.js';
import { RequirePermission } from '../../src/modules/workspaces/access/require-permission.decorator.js';
import { CreateWorkspaceDto } from '../../src/modules/workspaces/workspace.dto.js';
import { readJson, startApp, testConfig } from '../support.js';

describe('the name of a workspace', () => {
  const parse = async (body: unknown) =>
    (await new RequestValidationPipe().transform(body, {
      type: 'body',
      metatype: CreateWorkspaceDto,
    })) as CreateWorkspaceDto;

  const valid: [string, string][] = [
    ['  Engineering \t', 'Engineering'],
    ['Cafe\u0301', 'Caf\u00e9'],
    ['Zürich 🐎 & Co. <b>', 'Zürich 🐎 & Co. <b>'],
    ['🐎'.repeat(60), '🐎'.repeat(60)],
    ['7', '7'],
  ];
  for (const [sent, stored] of valid) {
    test(`${JSON.stringify(sent.slice(0, 24))} is accepted`, async () => {
      assert.equal((await parse({ name: sent })).name, stored);
    });
  }

  const invalid: [string, unknown][] = [
    ['a missing name', {}],
    ['an empty name', { name: '' }],
    ['spaces only', { name: ' \u00a0 ' }],
    ['invisible characters only', { name: '\u200b\u200d' }],
    ['61 characters', { name: 'x'.repeat(61) }],
    ['a line break', { name: 'A\nB' }],
    ['a null character', { name: 'A\u0000B' }],
    ['a mark that reverses text', { name: 'A\u202eB' }],
    ['half of a surrogate pair', { name: 'A\ud800B' }],
    ['a number', { name: 7 }],
    ['a list', { name: ['Engineering'] }],
    ['a role', { name: 'Engineering', role: 'OWNER' }],
    ['an owner', { name: 'Engineering', ownerId: 'x' }],
  ];
  for (const [name, body] of invalid) {
    test(`${name} is rejected`, async () => {
      await assert.rejects(
        parse(body),
        (error: unknown) => error instanceof ApiException && error.getStatus() === 400,
      );
    });
  }
});

describe('the API does not start with a workspace endpoint', () => {
  @Controller('workspaces/:workspaceId/a')
  class WithoutPermission {
    @Get()
    read() {}
  }
  @Controller('workspaces')
  class OtherParameter {
    @Delete(':id')
    remove() {}
  }
  @Controller('workspaces/:id/b')
  class PermissionForOtherParameter {
    @Get()
    @RequirePermission('workspace:view')
    read() {}
  }
  @Controller('workspaces/:workspaceId/c')
  class PublicEndpoint {
    @Get()
    @Public()
    @RequirePermission('workspace:view')
    read() {}
  }
  @Controller('reports')
  class PermissionWithoutWorkspace {
    @Get()
    @RequirePermission('workspace:view')
    read() {}
  }
  @Controller()
  class PathOnTheMethod {
    @Get(['reports', 'teams/:workspaceId/reports'])
    read() {}
  }

  const cases: [string, Type, string][] = [
    ['without a permission', WithoutPermission, 'GET /workspaces/:workspaceId/a/'],
    ['with another parameter', OtherParameter, 'DELETE /workspaces/:id'],
    [
      'with a permission and another parameter',
      PermissionForOtherParameter,
      'GET /workspaces/:id/b/',
    ],
    ['that is public', PublicEndpoint, 'GET /workspaces/:workspaceId/c/'],
    ['whose permission has no workspace', PermissionWithoutWorkspace, 'GET /reports/'],
    ['with the path on the method', PathOnTheMethod, 'GET /teams/:workspaceId/reports'],
  ];
  for (const [name, controller, route] of cases) {
    test(name, async () => {
      const config = testConfig();
      const start = startApp(config, {
        module: class TestModule {},
        imports: [AppModule.register(config)],
        controllers: [controller],
      });
      await assert.rejects(start, (error: Error) => {
        assert.deepEqual(error.message.split('\n').slice(1), [`- ${route}`]);
        return true;
      });
    });
  }
});

test('all workspace endpoints need a token and are documented', async () => {
  const { app, baseUrl } = await startApp(testConfig({ SWAGGER_ENABLED: 'true' }));
  try {
    const id = '10000000-0000-4000-8000-000000000001';
    for (const [method, path] of [
      ['POST', 'workspaces'],
      ['GET', 'workspaces'],
      ['GET', `workspaces/${id}`],
      ['GET', 'workspaces/invalid'],
      ['PATCH', `workspaces/${id}`],
      ['POST', `workspaces/${id}/delete`],
      ['POST', `workspaces/${id}/leave`],
      ['POST', `workspaces/${id}/transfer`],
      ['GET', `workspaces/${id}/members`],
      ['GET', `workspaces/${id}/members/${id}`],
      ['PATCH', `workspaces/${id}/members/${id}`],
      ['DELETE', `workspaces/${id}/members/${id}`],
      ['GET', `workspaces/${id}/invitations`],
      ['POST', `workspaces/${id}/invitations`],
      ['POST', `workspaces/${id}/invitations/${id}/resend`],
      ['DELETE', `workspaces/${id}/invitations/${id}`],
      ['GET', 'invitations'],
      ['POST', `invitations/${id}/accept`],
      ['POST', `invitations/${id}/decline`],
      ['POST', 'auth/confirm-email'],
      ['GET', 'deleted-workspaces'],
      ['POST', `deleted-workspaces/${id}/restore`],
    ] as const) {
      const response = await fetch(`${baseUrl}/api/v1/${path}`, { method });
      assert.equal(response.status, 401, `${method} ${path}`);
      assert.equal((await readJson(response))['code'], 'UNAUTHORIZED');
    }

    const document = (await readJson(await fetch(`${baseUrl}/docs-json`))) as {
      paths: Record<string, Record<string, { security: unknown; responses: object }>>;
    };
    const documented = Object.entries(document.paths)
      .filter(([path]) => /workspaces|invitations/.test(path))
      .flatMap(([path, methods]) =>
        Object.entries(methods).map(([method, { security, responses }]) => {
          const isPublic = path === '/api/v1/invitations/preview';
          assert.deepEqual(security, isPublic ? undefined : [{ bearer: [] }], path);
          return [`${method} ${path}`, Object.keys(responses).join(' ')];
        }),
      );
    assert.deepEqual(Object.fromEntries(documented), {
      'post /api/v1/workspaces': '201 400 401 403 429 500 503',
      'get /api/v1/workspaces': '200 401 500 503',
      'get /api/v1/workspaces/{workspaceId}': '200 401 403 404 500 503',
      'patch /api/v1/workspaces/{workspaceId}': '200 400 401 403 404 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/delete': '200 400 401 403 404 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/leave': '204 401 403 404 409 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/transfer': '200 400 401 403 404 409 429 500 503',
      'get /api/v1/workspaces/{workspaceId}/members': '200 400 401 403 404 500 503',
      'get /api/v1/workspaces/{workspaceId}/members/{userId}': '200 401 403 404 500 503',
      'patch /api/v1/workspaces/{workspaceId}/members/{userId}':
        '200 400 401 403 404 409 429 500 503',
      'delete /api/v1/workspaces/{workspaceId}/members/{userId}': '200 401 403 404 409 429 500 503',
      'get /api/v1/deleted-workspaces': '200 401 500 503',
      'post /api/v1/deleted-workspaces/{deletedWorkspaceId}/restore':
        '200 400 401 404 409 429 500 503',
      'get /api/v1/workspaces/{workspaceId}/invitations': '200 400 401 403 404 500 503',
      'post /api/v1/workspaces/{workspaceId}/invitations': '201 400 401 403 404 409 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/invitations/{invitationId}/resend':
        '200 401 403 404 409 429 500 503',
      'delete /api/v1/workspaces/{workspaceId}/invitations/{invitationId}':
        '204 401 403 404 409 429 500 503',
      'post /api/v1/invitations/preview': '200 400 409 429 500 503',
      'get /api/v1/invitations': '200 401 403 429 500 503',
      'post /api/v1/invitations/{invitationId}/accept': '200 400 401 403 404 409 429 500 503',
      'post /api/v1/invitations/{invitationId}/decline': '204 400 401 403 404 409 429 500 503',
      'get /api/v1/workspaces/{workspaceId}/assets': '200 400 401 403 404 500 503',
      'post /api/v1/workspaces/{workspaceId}/assets': '200 201 400 401 403 404 409 429 500 503',
      'get /api/v1/workspaces/{workspaceId}/assets/{assetId}': '200 401 403 404 500 503',
      'patch /api/v1/workspaces/{workspaceId}/assets/{assetId}':
        '200 400 401 403 404 409 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/assets/{assetId}/archive':
        '200 400 401 403 404 409 429 500 503',
      'post /api/v1/workspaces/{workspaceId}/assets/{assetId}/restore':
        '200 400 401 403 404 409 429 500 503',
      'get /api/v1/workspaces/{workspaceId}/assets/{assetId}/activity':
        '200 400 401 403 404 500 503',
    });
  } finally {
    await app.close();
  }
});
