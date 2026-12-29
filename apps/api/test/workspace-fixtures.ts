import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Type } from '@nestjs/common';
import { reserveInventoryNumbers } from '@nodewatch/db';
import { TestServer } from '@nodewatch/db/testing';
import type {
  AssetActivityResponse,
  AssetListResponse,
  AssetResponse,
  WorkspaceRole,
} from '@nodewatch/shared';
import { AppModule } from '../src/app.module.js';
import { BackgroundTasksService } from '../src/common/background/background-tasks.service.js';
import { ApiException } from '../src/common/errors/api-exception.js';
import { DatabaseService } from '../src/database/database.service.js';
import { WorkspaceAccessService } from '../src/modules/workspaces/access/workspace-access.service.js';
import { Client, ORIGIN } from './client.js';
import { SmtpSink } from './smtp-sink.js';
import { type RunningApp, startApp, testConfig } from './support.js';

/**
 * Workspaces with several people, in a database of their own. `join` writes members into the
 * database directly, which is faster than an invitation.
 */
export const ROLES: WorkspaceRole[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];

export let running: RunningApp;
export let db: DatabaseService['client'];
export let access: WorkspaceAccessService;
let server: TestServer;
export let databaseUrl: string;
export let mail: SmtpSink;

export function config(env: Record<string, string> = {}) {
  return testConfig(
    {
      CORS_ORIGIN: ORIGIN,
      AUTH_REGISTER_LIMIT_PER_IP: '1000',
      AUTH_LOGIN_LIMIT_PER_IP: '1000',
      AUTH_TOKEN_LIMIT_PER_IP: '1000',
      AUTH_EMAIL_LIMIT_PER_IP: '1000',
      ...mail.env,
      ...env,
    },
    databaseUrl,
  );
}

/** Pass controllers that exist only in the test, and settings that differ. */
export async function startFixtures(
  controllers: Type[] = [],
  env: Record<string, string> = {},
): Promise<void> {
  server = await TestServer.start();
  databaseUrl = await server.createDatabase();
  mail = await SmtpSink.start();
  const settings = config(env);
  running = await startApp(settings, {
    module: class TestModule {},
    imports: [AppModule.register(settings)],
    controllers,
  });
  Client.defaultUrl = `${running.baseUrl}/api/v1/auth`;
  db = running.app.get(DatabaseService).client;
  access = running.app.get(WorkspaceAccessService);
}

export async function stopFixtures(): Promise<void> {
  await running.app.close();
  await mail.stop();
  await server.stop();
}

/** Writes an asset into the database directly, for tests of other features. */
export const createAsset = (
  workspaceId: string,
  { ownerId = null, archivedAt = null }: { ownerId?: string | null; archivedAt?: Date | null } = {},
) =>
  db.$transaction(async (tx) => {
    const inventoryNumber = await reserveInventoryNumbers(tx, workspaceId);
    return tx.asset.create({
      data: { workspaceId, inventoryNumber, name: 'Server', type: 'SERVER', ownerId, archivedAt },
    });
  });

export interface Person {
  id: string;
  client: Client;
}

/** The client sends to `/auth`, so paths of other endpoints start one level higher. */
export const send = ({ client }: Person, method: string, path: string, body?: unknown) =>
  client.send(method, `../${path}`, body);
export const create = (person: Person, name = 'Engineering') =>
  send(person, 'POST', 'workspaces', { name });
export const open = (person: Person, id: string) => send(person, 'GET', `workspaces/${id}`);

export async function list(person: Person): Promise<Record<string, unknown>[]> {
  const { status, json } = await send(person, 'GET', 'workspaces');
  assert.equal(status, 200);
  return json as unknown as Record<string, unknown>[];
}

export async function person({
  verified = true,
  url = Client.defaultUrl,
  name = {},
}: {
  verified?: boolean;
  url?: string;
  name?: { firstName?: string; lastName?: string };
} = {}): Promise<Person> {
  const client = new Client(undefined, url);
  assert.equal((await client.register(name)).status, 202);
  assert.equal((await client.login()).status, 200);
  const { id } = await db.user.update({
    where: { email: client.email },
    data: { emailVerifiedAt: verified ? new Date() : null },
    select: { id: true },
  });
  return { id, client };
}

/** Sends a request about assets. Without an expected status, the caller checks the answer. */
export const assets = (
  actor: Person,
  workspaceId: string,
  method = 'GET',
  path = '',
  body?: unknown,
) => send(actor, method, `workspaces/${workspaceId}/assets${path}`, body);

/** Sends a request about one asset that must succeed. */
async function expectAsset(status: number, ...request: Parameters<typeof assets>) {
  const answer = await assets(...request);
  assert.equal(answer.status, status, answer.text);
  return answer.json as unknown as AssetResponse;
}

export const addAsset = (actor: Person, workspaceId: string, body: Record<string, unknown> = {}) =>
  expectAsset(201, actor, workspaceId, 'POST', '', {
    ...{ id: randomUUID(), name: 'Server', type: 'SERVER' },
    ...body,
  });
export const readAsset = (actor: Person, workspaceId: string, id: string) =>
  expectAsset(200, actor, workspaceId, 'GET', `/${id}`);
export const changeAsset = (actor: Person, workspaceId: string, id: string, body: object) =>
  expectAsset(200, actor, workspaceId, 'PATCH', `/${id}`, body);
export const archiveAsset = (actor: Person, workspaceId: string, id: string, version: number) =>
  expectAsset(200, actor, workspaceId, 'POST', `/${id}/archive`, { version });
export const restoreAsset = (actor: Person, workspaceId: string, id: string, version: number) =>
  expectAsset(200, actor, workspaceId, 'POST', `/${id}/restore`, { version });

export async function findAssets(actor: Person, workspaceId: string, query = '') {
  const answer = await assets(actor, workspaceId, 'GET', query && `?${query}`);
  assert.equal(answer.status, 200, answer.text);
  return answer.json as unknown as AssetListResponse;
}
export async function activityOf(actor: Person, workspaceId: string, id: string, query = '') {
  const answer = await assets(actor, workspaceId, 'GET', `/${id}/activity${query && `?${query}`}`);
  assert.equal(answer.status, 200, answer.text);
  return answer.json as unknown as AssetActivityResponse;
}

export async function workspaceOf(owner: Person, name?: string): Promise<string> {
  const { status, json } = await create(owner, name);
  assert.equal(status, 201);
  return json['id'] as string;
}

export async function join(
  workspaceId: string,
  { id }: Person,
  role: WorkspaceRole,
): Promise<void> {
  await db.membership.create({ data: { workspaceId, userId: id, role } });
}

export const softDelete = (id: string, deletedAt: Date | null = new Date()) =>
  db.workspace.update({ where: { id }, data: { deletedAt } });
export const owners = (workspaceId: string) =>
  db.membership.findMany({ where: { workspaceId, role: 'OWNER' }, select: { userId: true } });

export function hasCode(code: string) {
  return (error: unknown) => error instanceof ApiException && error.code === code;
}

/** Waits until as many other connections wait for a lock as expected. */
export async function untilBlocked(count: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const [row] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if ((row?.count ?? 0) >= count) return;
    assert.ok(Date.now() < deadline, 'the other transaction never waited');
    await delay(10);
  }
}

export const members = (workspaceId: string) =>
  db.membership.findMany({ where: { workspaceId }, select: { userId: true, role: true } });
export const eventsOf = (workspaceId: string) =>
  db.workspaceEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } });

export const invite = (actor: Person, workspaceId: string, email: string, role = 'MEMBER') =>
  send(actor, 'POST', `workspaces/${workspaceId}/invitations`, { email, role });
export const resend = (actor: Person, workspaceId: string, id: string) =>
  send(actor, 'POST', `workspaces/${workspaceId}/invitations/${id}/resend`);
export const revoke = (actor: Person, workspaceId: string, id: string) =>
  send(actor, 'DELETE', `workspaces/${workspaceId}/invitations/${id}`);
export const accept = (actor: Person, id: string, token?: string) =>
  send(actor, 'POST', `invitations/${id}/accept`, token && { token });
export const decline = (actor: Person, id: string, token?: string) =>
  send(actor, 'POST', `invitations/${id}/decline`, token && { token });
export const received = (actor: Person) => send(actor, 'GET', 'invitations');

/** Creates an invitation that must succeed, and returns its ID. */
export async function invited(
  actor: Person,
  workspaceId: string,
  email: string,
  role?: string,
): Promise<string> {
  const { status, json, text } = await invite(actor, workspaceId, email, role);
  assert.equal(status, 201, text);
  return json['id'] as string;
}

/** Waits for the emails, and returns those with an invitation. */
export async function invitationEmails(address: string, app = running.app) {
  await app.get(BackgroundTasksService).idle();
  return mail.sentTo(address).filter(({ subject }) => subject.includes('workspace'));
}

export async function latestToken(address: string): Promise<string> {
  const text = (await invitationEmails(address)).at(-1)?.text ?? '';
  const token = /\/invite\?token=([\w-]+)/.exec(text)?.[1];
  assert.ok(token, 'no invitation email');
  return token;
}

/** Moves the latest email into the past, as if the time had gone by. */
export async function passTime(id: string, seconds: number): Promise<void> {
  await db.$executeRaw`
    UPDATE "WorkspaceInvitation" SET
      "createdAt" = "createdAt" - make_interval(secs => ${seconds}::int),
      "lastSentAt" = "lastSentAt" - make_interval(secs => ${seconds}::int),
      "expiresAt" = "expiresAt" - make_interval(secs => ${seconds}::int)
    WHERE id = ${id}::uuid`;
}
