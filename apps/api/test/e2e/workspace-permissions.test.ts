import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createHash } from 'node:crypto';
import { Client, PASSWORD } from '../client.js';
import { readJson } from '../support.js';
import {
  createAsset,
  db,
  type Person,
  person,
  running,
  send,
  startFixtures,
  stopFixtures,
} from '../workspace-fixtures.js';

/**
 * Every endpoint for every kind of user. The expected statuses are written by hand from the
 * approved rules, so that a mistake in the code cannot repeat itself here.
 */
const KINDS = [
  'owner',
  'admin',
  'member',
  'viewer',
  'removed',
  'outsider',
  'unverified',
  'signed out',
] as const;
type Kind = (typeof KINDS)[number];

const NAME = 'Engineering';
const password = { currentPassword: PASSWORD };
const confirmed = { ...password, workspaceName: NAME };

let people: Record<Kind, Person>;
/** An owner of another workspace, whom no case changes. */
let bystander: Person;
/** Has no membership, so that every case can invite them. */
let guest: Person;

before(async () => {
  await startFixtures([], {
    SWAGGER_ENABLED: 'true',
    AUTH_REAUTHENTICATION_LIMIT: '1000',
    WORKSPACE_LIMIT_PER_USER: '1000',
    INVITATION_LIMIT_PER_USER: '1000',
    INVITATION_RECIPIENT_LIMIT: '1000',
  });
  const verified = await Promise.all(KINDS.slice(0, 6).map(() => person()));
  const [owner, admin, member, viewer, removed, outsider] = verified as [
    Person,
    Person,
    Person,
    Person,
    Person,
    Person,
  ];
  const unverified = await person({ verified: false });
  const signedOut = { id: randomUUID(), client: new Client() };
  people = { owner, admin, member, viewer, removed, outsider, unverified, 'signed out': signedOut };
  bystander = await person();
  guest = await person();
  await createWorkspace(outsider);
});
after(stopFixtures);

const createWorkspace = (owner: Person) =>
  db.workspace.create({
    data: { name: NAME, memberships: { create: { userId: owner.id, role: 'OWNER' } } },
  });

interface Setting {
  workspace: string;
  /** A member with the role Member, whom the case may change. */
  target: string;
  invitation: string;
  email: string;
  asset: string;
  archivedAsset: string;
}

/** A new workspace for each case, because many of them change it. */
async function prepare(deletedAt: Date | null): Promise<Setting> {
  const { id: workspaceId } = await createWorkspace(people.owner);
  await db.membership.createMany({
    data: [
      { workspaceId, userId: people.admin.id, role: 'ADMIN' },
      { workspaceId, userId: people.member.id, role: 'MEMBER' },
      { workspaceId, userId: people.viewer.id, role: 'VIEWER' },
      // The address is not verified any more, for example because an operator has reset it.
      { workspaceId, userId: people.unverified.id, role: 'ADMIN' },
      { workspaceId, userId: bystander.id, role: 'MEMBER' },
    ],
  });
  const lastSentAt = new Date(Date.now() - 120_000);
  const { id } = await db.workspaceInvitation.create({
    data: {
      workspaceId,
      email: guest.client.email,
      role: 'VIEWER',
      tokenDigest: randomUUID(),
      invitedById: people.owner.id,
      delivery: 'SENT',
      lastSentAt,
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  const { id: asset } = await createAsset(workspaceId);
  const { id: archivedAsset } = await createAsset(workspaceId, { archivedAt: new Date() });
  if (deletedAt) await db.workspace.update({ where: { id: workspaceId }, data: { deletedAt } });
  return {
    workspace: workspaceId,
    target: bystander.id,
    invitation: id,
    email: `new-${randomUUID()}@example.test`,
    asset,
    archivedAsset,
  };
}

type Call = (setting: Setting) => [path: string, body?: unknown];
/** Owner, admin, member, viewer, removed, outsider, unverified admin, signed out. */
type Expected = [number, number, number, number, number, number, number, number];

const NEVER: Expected = [404, 404, 404, 404, 404, 404, 404, 401];
const ALL: Expected = [200, 200, 200, 200, 404, 404, 200, 401];
const MANAGERS: Expected = [200, 200, 403, 403, 404, 404, 200, 401];
const OWNER: Expected = [200, 403, 403, 403, 404, 404, 403, 401];
const as = (expected: Expected, success: number) =>
  expected.map((status) => (status === 200 ? success : status)) as Expected;

const WORKSPACE = 'workspaces/{workspaceId}';
const INVITATION = `${WORKSPACE}/invitations/{invitationId}`;
const MEMBER = `${WORKSPACE}/members/{userId}`;

const ASSETS = `${WORKSPACE}/assets`;
const ASSET = `${ASSETS}/{assetId}`;

const INSIDE: Record<string, [Call, Expected]> = {
  [`get ${WORKSPACE}`]: [({ workspace }) => [`workspaces/${workspace}`], ALL],
  [`patch ${WORKSPACE}`]: [
    ({ workspace }) => [`workspaces/${workspace}`, { name: 'New' }],
    MANAGERS,
  ],
  [`post ${WORKSPACE}/delete`]: [
    ({ workspace }) => [`workspaces/${workspace}/delete`, confirmed],
    OWNER,
  ],
  [`post ${WORKSPACE}/leave`]: [
    ({ workspace }) => [`workspaces/${workspace}/leave`],
    // The owner has to transfer the workspace first.
    [409, 204, 204, 204, 404, 404, 204, 401],
  ],
  [`post ${WORKSPACE}/transfer`]: [
    ({ workspace, target }) => [
      `workspaces/${workspace}/transfer`,
      { ...confirmed, userId: target },
    ],
    OWNER,
  ],
  [`get ${WORKSPACE}/members`]: [({ workspace }) => [`workspaces/${workspace}/members`], ALL],
  [`get ${MEMBER}`]: [
    ({ workspace, target }) => [`workspaces/${workspace}/members/${target}`],
    ALL,
  ],
  [`patch ${MEMBER}`]: [
    ({ workspace, target }) => [`workspaces/${workspace}/members/${target}`, { role: 'VIEWER' }],
    MANAGERS,
  ],
  [`delete ${MEMBER}`]: [
    ({ workspace, target }) => [`workspaces/${workspace}/members/${target}`],
    MANAGERS,
  ],
  [`get ${WORKSPACE}/invitations`]: [
    ({ workspace }) => [`workspaces/${workspace}/invitations`],
    MANAGERS,
  ],
  [`post ${WORKSPACE}/invitations`]: [
    ({ workspace, email }) => [`workspaces/${workspace}/invitations`, { email, role: 'MEMBER' }],
    as(MANAGERS, 201),
  ],
  [`post ${INVITATION}/resend`]: [
    ({ workspace, invitation }) => [`workspaces/${workspace}/invitations/${invitation}/resend`],
    MANAGERS,
  ],
  [`delete ${INVITATION}`]: [
    ({ workspace, invitation }) => [`workspaces/${workspace}/invitations/${invitation}`],
    as(MANAGERS, 204),
  ],
  [`get ${ASSETS}`]: [({ workspace }) => [`workspaces/${workspace}/assets`], ALL],
  [`post ${ASSETS}`]: [
    ({ workspace }) => [
      `workspaces/${workspace}/assets`,
      { id: randomUUID(), name: 'Printer', type: 'PRINTER' },
    ],
    as(MANAGERS, 201),
  ],
  [`get ${ASSET}`]: [({ workspace, asset }) => [`workspaces/${workspace}/assets/${asset}`], ALL],
  [`patch ${ASSET}`]: [
    ({ workspace, asset }) => [
      `workspaces/${workspace}/assets/${asset}`,
      { version: 1, name: 'New' },
    ],
    MANAGERS,
  ],
  [`post ${ASSET}/archive`]: [
    ({ workspace, asset }) => [`workspaces/${workspace}/assets/${asset}/archive`, { version: 1 }],
    MANAGERS,
  ],
  [`post ${ASSET}/restore`]: [
    ({ workspace, archivedAsset }) => [
      `workspaces/${workspace}/assets/${archivedAsset}/restore`,
      { version: 1 },
    ],
    MANAGERS,
  ],
  [`get ${ASSET}/activity`]: [
    ({ workspace, asset }) => [`workspaces/${workspace}/assets/${asset}/activity`],
    ALL,
  ],
};

/** Not inside a workspace, so they depend on the account only. */
const OUTSIDE: Record<string, [Call, Expected]> = {
  'get workspaces': [() => ['workspaces'], [200, 200, 200, 200, 200, 200, 200, 401]],
  'post workspaces': [
    () => ['workspaces', { name: NAME }],
    [201, 201, 201, 201, 201, 201, 403, 401],
  ],
  'get deleted-workspaces': [
    () => ['deleted-workspaces'],
    [200, 200, 200, 200, 200, 200, 200, 401],
  ],
  // The guest is none of them, so the invitation does not exist for them.
  'get invitations': [() => ['invitations'], [200, 200, 200, 200, 200, 200, 403, 401]],
  'post invitations/{invitationId}/accept': [
    ({ invitation }) => [`invitations/${invitation}/accept`],
    [404, 404, 404, 404, 404, 404, 403, 401],
  ],
  'post invitations/{invitationId}/decline': [
    ({ invitation }) => [`invitations/${invitation}/decline`],
    [404, 404, 404, 404, 404, 404, 403, 401],
  ],
  'post invitations/preview': [
    () => ['invitations/preview', { token: 'invented' }],
    [400, 400, 400, 400, 400, 400, 400, 400],
  ],
};

const RESTORE = 'post deleted-workspaces/{deletedWorkspaceId}/restore';
const restore: Call = ({ workspace }) => [`deleted-workspaces/${workspace}/restore`, password];

const stateOf = async (id: string) => ({
  workspace: await db.workspace.findUnique({ where: { id } }),
  members: await db.membership.findMany({ where: { workspaceId: id }, orderBy: { userId: 'asc' } }),
  invitations: await db.workspaceInvitation.findMany({ where: { workspaceId: id } }),
  assets: await db.asset.findMany({ where: { workspaceId: id }, orderBy: { id: 'asc' } }),
  counter: await db.workspaceCounter.findMany({ where: { workspaceId: id } }),
  events: await db.workspaceEvent.count({ where: { workspaceId: id } }),
});

async function check(endpoint: string, call: Call, expected: Expected, deletedAt: Date | null) {
  const method = endpoint.split(' ')[0]?.toUpperCase() ?? '';
  for (const [index, kind] of KINDS.entries()) {
    const setting = await prepare(deletedAt);
    const before = await stateOf(setting.workspace);
    const { status, text } = await send(people[kind], method, ...call(setting));
    assert.equal(status, expected[index], `${endpoint} as ${kind}: ${text}`);
    if (status >= 400) {
      assert.deepEqual(await stateOf(setting.workspace), before, `${endpoint} as ${kind}`);
    }
  }
}

test('the table contains every endpoint', async () => {
  const document = (await readJson(await fetch(`${running.baseUrl}/docs-json`))) as {
    paths: Record<string, object>;
  };
  const documented = Object.entries(document.paths)
    .filter(([path]) => /workspaces|invitations/.test(path))
    .flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method} ${path.replace('/api/v1/', '')}`),
    );
  const listed = [...Object.keys(INSIDE), ...Object.keys(OUTSIDE), RESTORE];
  assert.deepEqual(listed.sort(), documented.sort());
});

test('active workspaces', async (t) => {
  for (const [endpoint, [call, expected]] of Object.entries({ ...INSIDE, ...OUTSIDE })) {
    await t.test(endpoint, () => check(endpoint, call, expected, null));
  }
  // An active workspace is no deleted one, not even for its owner.
  await t.test(RESTORE, () => check(RESTORE, restore, NEVER, null));
});

test('deleted workspaces', async (t) => {
  const deletedAt = new Date();
  for (const [endpoint, [call]] of Object.entries(INSIDE)) {
    await t.test(endpoint, () => check(endpoint, call, NEVER, deletedAt));
  }
  await t.test(RESTORE, () => check(RESTORE, restore, NEVER.with(0, 200) as Expected, deletedAt));
});

test('admins manage neither admins, the owner nor invitations of admins', async () => {
  for (const kind of ['owner', 'unverified'] as const) {
    const { workspace } = await prepare(null);
    const path = `workspaces/${workspace}/members/${people[kind].id}`;
    assert.equal((await send(people.admin, 'PATCH', path, { role: 'VIEWER' })).status, 403, kind);
    assert.equal((await send(people.admin, 'DELETE', path)).status, 403, kind);
  }
  const { workspace, invitation, email } = await prepare(null);
  await db.workspaceInvitation.updateMany({ where: { id: invitation }, data: { role: 'ADMIN' } });
  const path = `workspaces/${workspace}/invitations`;
  const offer = await send(people.admin, 'POST', path, { email, role: 'ADMIN' });
  assert.equal(offer.status, 403);
  assert.equal((await send(people.admin, 'POST', `${path}/${invitation}/resend`)).status, 403);
  assert.equal((await send(people.admin, 'DELETE', `${path}/${invitation}`)).status, 403);
});

test('the invited person can answer, but not the members who invited them', async () => {
  for (const [answer, status] of [
    ['accept', 200],
    ['decline', 204],
  ] as const) {
    const { invitation, workspace } = await prepare(null);
    const token = randomUUID();
    await db.workspaceInvitation.updateMany({
      where: { id: invitation },
      data: { tokenDigest: createHash('sha256').update(token).digest('hex') },
    });
    const path = `invitations/${invitation}/${answer}`;
    // Even with the link.
    for (const kind of ['owner', 'removed'] as const) {
      const refused = await send(people[kind], 'POST', path, { token });
      assert.deepEqual([refused.status, refused.json['code']], [403, 'WRONG_ACCOUNT'], kind);
    }
    assert.equal((await send(guest, 'POST', path, { token })).status, status);
    const open = await send(guest, 'GET', `workspaces/${workspace}`);
    assert.equal(open.status, answer === 'accept' ? 200 : 404);
  }
});
