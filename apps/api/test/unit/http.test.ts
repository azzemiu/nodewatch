import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsString, ValidateNested } from 'class-validator';
import { AppModule } from '../../src/app.module.js';
import type { AppConfig } from '../../src/config/app-config.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { Public } from '../../src/modules/auth/decorators/public.decorator.js';
import { captureOutput, readJson, type RunningApp, startApp, testConfig } from '../support.js';

const ORIGIN = 'https://app.example.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

class OwnerDto {
  @IsString()
  email!: string;
}

class ExampleDto {
  @IsString()
  name!: string;

  @IsInt()
  count!: number;

  @ValidateNested()
  @Type(() => OwnerDto)
  owner!: OwnerDto;
}

class PageDto {
  @Type(() => Number)
  @IsInt()
  page!: number;
}

/** Endpoints that exist only in this test. */
@Public()
@Controller('example')
class ExampleController {
  private readonly logger = new Logger('Example');

  constructor(private readonly database: DatabaseService) {}

  @Post()
  create(@Body() body: ExampleDto) {
    return { isDto: body instanceof ExampleDto, body };
  }

  @Get('page')
  page(@Query() query: PageDto) {
    return query;
  }

  @Get('primitive')
  primitive(@Query('value') value: number) {
    return { value };
  }

  @Get('unauthorized')
  unauthorized() {
    throw new UnauthorizedException();
  }

  @Get('forbidden')
  forbidden() {
    throw new ForbiddenException('internal-detail');
  }

  @Get('conflict')
  conflict() {
    throw new ConflictException();
  }

  @Get('crash')
  crash() {
    throw new Error('internal-detail');
  }

  @Get('database')
  query() {
    return this.database.client.workspace.count();
  }

  @Get('log')
  async log() {
    await Promise.resolve();
    this.logger.log('Inside a handler', { item: 7 });
    return {};
  }
}

function start(config: AppConfig): Promise<RunningApp> {
  const module = AppModule.register(config);
  return startApp(config, { ...module, controllers: [ExampleController] });
}

describe('without a database', () => {
  let running: RunningApp;
  let api: string;

  before(async () => {
    running = await start(testConfig({ CORS_ORIGIN: ORIGIN, LOG_LEVEL: 'info' }));
    api = `${running.baseUrl}/api/v1`;
  });
  after(() => running.app.close());

  function post(body: string, type = 'application/json') {
    return fetch(`${api}/example`, { method: 'POST', headers: { 'Content-Type': type }, body });
  }

  test('the API starts and reports that it is running', async () => {
    const response = await fetch(`${api}/health`);
    assert.equal(response.status, 200);
    const { timestamp, ...body } = await readJson(response);
    assert.deepEqual(body, { status: 'ok', service: 'nodewatch-api' });
    assert.equal(new Date(String(timestamp)).toISOString(), timestamp);
  });

  test('readiness answers 503 in the standard format', async () => {
    const response = await fetch(`${api}/health/ready`);
    assert.equal(response.status, 503);
    const { timestamp, requestId, ...body } = await readJson(response);
    assert.ok(timestamp);
    assert.equal(requestId, response.headers.get('x-request-id'));
    assert.deepEqual(body, {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'The database is temporarily unavailable',
      path: '/api/v1/health/ready',
    });
  });

  test('a query in any endpoint reports the unavailable database', async () => {
    const response = await fetch(`${api}/example/database`);
    assert.equal(response.status, 503);
    assert.equal((await readJson(response))['code'], 'DATABASE_UNAVAILABLE');
  });

  test('every request gets its own ID, and client IDs are ignored', async () => {
    const ids = await Promise.all(
      [1, 2].map(async () => {
        const response = await fetch(`${api}/health`, { headers: { 'X-Request-Id': 'forged' } });
        return response.headers.get('x-request-id') ?? '';
      }),
    );
    assert.match(ids[0] ?? '', UUID);
    assert.match(ids[1] ?? '', UUID);
    assert.notEqual(ids[0], ids[1]);
  });

  for (const path of ['/unknown?token=query-secret', '/api/health', '/docs', '/docs-json']) {
    test(`${path} is an unknown route`, async () => {
      const response = await fetch(running.baseUrl + path);
      assert.equal(response.status, 404);
      const body = await readJson(response);
      assert.equal(body['code'], 'NOT_FOUND');
      assert.equal(body['message'], 'Resource not found');
      assert.equal(body['path'], path.split('?')[0]);
      assert.doesNotMatch(JSON.stringify(body), /secret/);
    });
  }

  for (const [path, status, code] of [
    ['unauthorized', 401, 'UNAUTHORIZED'],
    ['forbidden', 403, 'FORBIDDEN'],
    ['conflict', 409, 'CONFLICT'],
    ['crash', 500, 'INTERNAL_SERVER_ERROR'],
  ] as const) {
    test(`an error in a handler becomes ${status} ${code}`, async () => {
      const response = await fetch(`${api}/example/${path}`);
      assert.equal(response.status, status);
      const text = await response.text();
      assert.equal((JSON.parse(text) as { code: string }).code, code);
      assert.doesNotMatch(text, /internal-detail|stack|\.js/);
    });
  }

  test('a valid body becomes a DTO', async () => {
    const body = { name: 'a', count: 1, owner: { email: 'a@example.test' } };
    const response = await post(JSON.stringify(body));
    assert.equal(response.status, 201);
    assert.deepEqual(await readJson(response), { isDto: true, body });
  });

  test('invalid, missing and unexpected properties are reported by field', async () => {
    const response = await post(
      JSON.stringify({ name: 'a', count: '1', extra: true, owner: { admin: true } }),
    );
    assert.equal(response.status, 400);
    const body = await readJson(response);
    assert.equal(body['code'], 'VALIDATION_ERROR');
    assert.equal(body['message'], 'Invalid request data');
    const errors = body['errors'] as { field: string; messages: string[] }[];
    assert.deepEqual(errors.map(({ field }) => field).sort(), [
      'count',
      'extra',
      'owner.admin',
      'owner.email',
    ]);
    const count = errors.find(({ field }) => field === 'count');
    assert.deepEqual(count?.messages, ['count must be an integer number']);
  });

  test('values are converted only where a DTO asks for it', async () => {
    assert.deepEqual(await readJson(await fetch(`${api}/example/page?page=2`)), { page: 2 });
    assert.equal((await fetch(`${api}/example/page?page=2x`)).status, 400);
    const primitive = await fetch(`${api}/example/primitive?value=`);
    assert.deepEqual(await readJson(primitive), { value: '' });
  });

  test('malformed and oversized bodies are rejected without echoing them', async () => {
    const malformed = await post('{"password": body-secret}');
    assert.equal(malformed.status, 400);
    assert.doesNotMatch(await malformed.text(), /secret/);

    const oversized = await post(JSON.stringify({ name: 'a'.repeat(101 * 1024) }));
    assert.equal(oversized.status, 413);
    const body = await readJson(oversized);
    assert.equal(body['code'], 'PAYLOAD_TOO_LARGE');
    assert.equal(body['requestId'], oversized.headers.get('x-request-id'));
  });

  test('errors outside the API prefix have the same format', async () => {
    const response = await fetch(`${running.baseUrl}/unknown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{body-secret',
    });
    assert.equal(response.status, 400);
    const text = await response.text();
    assert.equal((JSON.parse(text) as { code: string }).code, 'BAD_REQUEST');
    assert.doesNotMatch(text, /secret|stack/);
  });

  test('form bodies are not parsed', async () => {
    assert.equal((await post('name=a', 'application/x-www-form-urlencoded')).status, 400);
  });

  test('only configured origins may read responses', async () => {
    const allowed = await fetch(`${api}/health`, { headers: { Origin: ORIGIN } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
    assert.equal(allowed.headers.get('access-control-expose-headers'), 'X-Request-Id,Retry-After');

    for (const origin of ['https://evil.example.com', `${ORIGIN}.evil.example.com`, 'null']) {
      const denied = await fetch(`${api}/health`, { headers: { Origin: origin } });
      assert.equal(denied.headers.get('access-control-allow-origin'), null);
    }
  });

  test('security headers are present and the framework is not disclosed', async () => {
    const { headers } = await fetch(`${api}/health`);
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.match(headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.equal(headers.get('x-powered-by'), null);
  });

  test('logs are structured, correlated and free of request data', async (t) => {
    const lines = captureOutput(t);
    const response = await fetch(`${api}/example/log?token=query-secret`, {
      headers: { Authorization: 'Bearer header-secret', Cookie: 'session=cookie-secret' },
    });
    await response.text();
    await post('{"name": "body-secret"}');
    await (await fetch(`${api}/example/crash`)).text();
    await new Promise((resolve) => setTimeout(resolve, 50));

    const requestId = response.headers.get('x-request-id');
    const records = lines
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const own = records.filter((record) => record['requestId'] === requestId);
    const inside = own.find((record) => record['context'] === 'Example');
    assert.equal(inside?.['item'], 7);

    const completed = own.find((record) => record['context'] === 'HTTP');
    assert.ok(completed);
    assert.equal(completed['level'], 'info');
    assert.equal(completed['method'], 'GET');
    assert.equal(completed['path'], '/api/v1/example/log');
    assert.equal(completed['statusCode'], 200);
    assert.equal(typeof completed['durationMs'], 'number');
    assert.equal(new Date(String(completed['timestamp'])).toISOString(), completed['timestamp']);

    const failure = records.find((record) => record['message'] === 'Request failed');
    assert.match(String(failure?.['detail']), /internal-detail/);
    assert.doesNotMatch(lines.join(''), /-secret/);
  });
});

describe('documentation', () => {
  test('is served in development with the security headers', async () => {
    const { app, baseUrl } = await start(testConfig({ NODE_ENV: 'development' }));
    try {
      const page = await fetch(`${baseUrl}/docs`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /Nodewatch API/);
      assert.doesNotMatch(
        page.headers.get('content-security-policy') ?? '',
        /upgrade-insecure-requests/,
      );

      const document = (await (await fetch(`${baseUrl}/docs-json`)).json()) as {
        info: Record<string, string>;
        paths: Record<string, { get?: { responses: Record<string, unknown> } }>;
      };
      assert.equal(document.info['title'], 'Nodewatch API');
      assert.equal(document.info['version'], '0.1.0');
      const health = document.paths['/api/v1/health']?.get?.responses ?? {};
      const ready = document.paths['/api/v1/health/ready']?.get?.responses ?? {};
      assert.deepEqual(Object.keys(health), ['200', '500']);
      assert.deepEqual(Object.keys(ready), ['200', '500', '503']);
    } finally {
      await app.close();
    }
  });

  test('is not served in production', async () => {
    const config = testConfig({ NODE_ENV: 'production', CORS_ORIGIN: ORIGIN });
    const { app, baseUrl } = await start(config);
    try {
      for (const path of ['/docs', '/docs-json', '/docs-yaml', '/docs/swagger-ui-init.js']) {
        assert.equal((await fetch(baseUrl + path)).status, 404, path);
      }
      assert.equal((await fetch(`${baseUrl}/api/v1/health`)).status, 200);
    } finally {
      await app.close();
    }
  });
});
