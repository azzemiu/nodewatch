import {
  type Activity,
  type Asset,
  type AssetKind,
  DAY,
  duration,
  type Failure,
  hash,
  type Importance,
  type Incident,
  type Invitation,
  ME,
  type Member,
  type Notice,
  outageOf,
  type Person,
  type Priority,
  type Role,
  type Task,
  type Workspace,
} from './model';

/** Invented data for the fourth concept. The same scenario is always exactly the same. */
export const SCENARIOS = [
  { id: 'standard', label: 'Standard', text: '24 people, 80 assets, several incidents' },
  { id: 'outage', label: 'Major outage', text: 'One site fails and most incidents have nobody' },
  { id: 'large', label: 'Large', text: '200 people, 1,000 assets, 12 workspaces' },
  { id: 'small', label: 'Small team', text: '5 people, 10 assets' },
  { id: 'new', label: 'New workspace', text: 'One owner and nothing else' },
  { id: 'none', label: 'No workspace', text: 'After signing up, with an invitation' },
] as const;
export type ScenarioId = (typeof SCENARIOS)[number]['id'];

export const MY_PROFILE: Person = {
  id: ME,
  name: 'Mira Novak',
  email: 'mira.novak@example.com',
};

const TEAM = [
  'Jonas Berg',
  'Sam Okafor',
  'Priya Raman',
  'Lena Fischer',
  'Tomas Varga',
  'Daniel Reyes',
  'Hannah Weiss',
  'Aiko Mori',
];
const FIRST =
  'Ana Bruno Celia David Elif Farid Greta Henrik Ines Jakub Karin Louis Maya Nils Olga Pavel Rosa Stefan Tara Viktor'.split(
    ' ',
  );
const LAST =
  'Lindqvist Costa Dubois Brandt Kowalski Haddad Petrov Nielsen Silva Tanaka Moreau Keller'.split(
    ' ',
  );
const SITES = ['Hamburg', 'Rotterdam', 'Gdansk', 'Antwerp', 'Bremen', 'Lisbon'];
const CODE: Record<string, string> = {
  Hamburg: 'ham',
  Rotterdam: 'rtm',
  Gdansk: 'gdn',
  Antwerp: 'anr',
  Bremen: 'bre',
  Lisbon: 'lis',
};
const SERVICES: [string, number, Importance][] = [
  ['Customer portal', 184, 'CRITICAL'],
  ['Scanner gateway', 92, 'CRITICAL'],
  ['Freight tracking', 205, 'CRITICAL'],
  ['Customs documents', 340, 'HIGH'],
  ['Payroll export', 610, 'NORMAL'],
  ['Invoice archive', 260, 'NORMAL'],
  ['Supplier portal', 240, 'HIGH'],
  ['Route planner', 310, 'HIGH'],
  ['Timesheets', 120, 'NORMAL'],
  ['Public website', 86, 'HIGH'],
  ['Staff sign-in', 58, 'CRITICAL'],
  ['Webmail', 79, 'HIGH'],
  ['Rate calculator', 158, 'NORMAL'],
  ['Label printing', 65, 'HIGH'],
  ['Dock booking', 143, 'HIGH'],
  ['Order import', 420, 'CRITICAL'],
  ['Stock levels', 133, 'HIGH'],
  ['Returns desk', 176, 'NORMAL'],
  ['Driver app API', 74, 'CRITICAL'],
  ['File exchange', 290, 'NORMAL'],
  ['Tariff lookup', 98, 'NORMAL'],
  ['Monitoring proxy', 41, 'NORMAL'],
  ['Training portal', 212, 'NORMAL'],
  ['Pallet registry', 119, 'NORMAL'],
  ['Meeting rooms', 88, 'NORMAL'],
  ['Purchase orders', 330, 'HIGH'],
  ['Damage reports', 167, 'NORMAL'],
  ['Yard cameras', 230, 'NORMAL'],
  ['Weighbridge', 54, 'HIGH'],
  ['Phone directory', 47, 'NORMAL'],
];
const PROBLEMS = [
  'HTTP 503',
  'Timeout after 5 s',
  'HTTP 500',
  'Connection refused',
  'HTTP 502',
  'Certificate expired',
  'DNS lookup failed',
];
const OUTCOMES = [
  'A worker process ran out of memory. The limit is higher now, and an alert follows at 80%.',
  'The certificate had expired. It was renewed, and renewals are automatic now.',
  'The disk of the database was full of old logs. They were deleted, and rotation is on.',
  'A firewall rule blocked the new address. The rule was corrected.',
  'The provider had an outage. Nothing had to change on our side.',
  'A release contained a wrong setting. It was rolled back and corrected.',
];
const PLANNED: [string, Priority, string[]][] = [
  ['Update the firewall firmware', 'HIGH', ['Security']],
  ['Test restoring a backup', 'HIGH', ['Backup']],
  ['Rotate the logs', 'NORMAL', ['Maintenance']],
  ['Replace the fan', 'NORMAL', ['Hardware']],
  ['Review who still needs access', 'NORMAL', ['Security', 'Access']],
  ['Move to the new subnet', 'NORMAL', ['Network']],
  ['Install the pending updates', 'NORMAL', ['Maintenance']],
  ['Document how to restart it', 'LOW', ['Documentation']],
  ['Find out why it answers slowly', 'HIGH', ['Performance']],
  ['Renew the certificate', 'HIGH', ['Security']],
  ['Check the power supply', 'LOW', ['Hardware']],
  ['Remove the old user accounts', 'LOW', ['Access']],
];
const LATER: [string, Priority, string[]][] = [
  ['Renew certificates 30 days before they expire', 'HIGH', ['Security']],
  ['Add an alert for a full disk', 'HIGH', ['Monitoring']],
  ['Write down what fixed the outage', 'NORMAL', ['Documentation']],
  ['Limit the memory of the workers', 'NORMAL', ['Performance']],
];
const REMARKS = [
  'The logs show the first error two minutes before the check failed.',
  'I asked the provider. They are looking at it.',
  'Restarted it once. No change so far.',
  'This is the same thing as last month. The follow-up task is still open.',
  'It works again from the office network. I will watch it for a while.',
];

function random(seed: string) {
  let state = Math.floor(hash(seed) * 4294967296);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return {
    next,
    int,
    pick: <Item>(items: readonly Item[]): Item => items[int(0, items.length - 1)]!,
  };
}

/** Something that happens now. Minutes before the start of the prototype. */
interface Trouble {
  service: string;
  since: number;
  problem?: string;
  /** Who took it, and how many minutes after the incident. */
  taken?: [person: number | 'me', after: number];
  /** The service answers again since then. */
  back?: number;
  kind?: 'gap' | 'slow' | 'paused';
  factor?: number;
  hasNoOwner?: boolean;
}
interface Plan {
  id: string;
  name: string;
  role: Role;
  people: number;
  assets: number;
  sites: number;
  tasks: number;
  /** Resolved incidents of the last 30 days. */
  history: number;
  troubles: Trouble[];
  invitations?: number;
}

function peopleOf(plan: Plan, { int }: ReturnType<typeof random>): Member[] {
  const names = [...TEAM];
  for (const last of LAST) for (const first of FIRST) names.push(`${first} ${last}`);
  // Mixed, so that neighbors do not share their last name.
  const rest = names.slice(TEAM.length).sort((a, b) => hash(a) - hash(b));
  const all = [...TEAM, ...rest].slice(0, plan.people - 1);
  const members = all.map((name, index): Member => {
    const role: Role =
      index === 0 && plan.role !== 'OWNER'
        ? 'OWNER'
        : index % 9 === 2
          ? 'ADMIN'
          : index > 8 && index % 7 === 3
            ? 'VIEWER'
            : 'MEMBER';
    return {
      id: `p${index}`,
      name,
      email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
      role,
      joinedAt: -int(20, 700) * DAY,
    };
  });
  const me: Member = { ...MY_PROFILE, role: plan.role, joinedAt: -412 * DAY };
  return plan.role === 'OWNER' ? [me, ...members] : [members[0]!, me, ...members.slice(1)];
}

function assetsOf(plan: Plan, workers: Member[], rng: ReturnType<typeof random>): Asset[] {
  const sites = SITES.slice(0, plan.sites);
  const parts: [AssetKind, number][] =
    plan.assets < 20
      ? [
          ['SERVICE', 6],
          ['SERVER', 2],
          ['NETWORK_DEVICE', 1],
          ['COMPUTER', plan.assets - 9],
        ]
      : [
          ['SERVICE', Math.max(Math.round(plan.assets * 0.17), SERVICES.length)],
          ['SERVER', Math.round(plan.assets * 0.3)],
          ['NETWORK_DEVICE', Math.round(plan.assets * 0.12)],
        ];
  const used = parts.reduce((sum, [, count]) => sum + count, 0);
  if (used < plan.assets) parts.push(['COMPUTER', plan.assets - used]);
  const list: Asset[] = [];
  for (const [kind, count] of parts) {
    for (let index = 0; index < count; index++) {
      const site = sites[index % sites.length]!;
      const code = CODE[site]!;
      const number = String(Math.floor(index / sites.length) + 1).padStart(2, '0');
      const [base, ms, importance] = SERVICES[index % SERVICES.length]!;
      const round = Math.floor(index / SERVICES.length);
      const name = {
        SERVICE: round === 0 ? base : `${base} ${sites[round % sites.length]!}`,
        SERVER: `${code}-${['app', 'db', 'web', 'backup'][index % 4]!}-${number}`,
        NETWORK_DEVICE: `${['Core switch', 'Firewall', 'Access point'][index % 3]!} ${code.toUpperCase()} ${number}`,
        COMPUTER: `${['Dispatch desk', 'Reception', 'Loading bay', 'Office laptop'][index % 4]!} ${code.toUpperCase()} ${number}`,
      }[kind];
      const id = `${kind[0]!.toLowerCase()}${kind === 'SERVER' ? 'r' : ''}${index}`;
      const host = base.toLowerCase().replaceAll(' ', '-');
      const isMonitored = kind === 'SERVICE' || (kind === 'SERVER' && index % 4 === 2);
      list.push({
        id,
        name,
        kind,
        site,
        address:
          kind === 'SERVICE'
            ? `${host}${round ? `.${CODE[sites[round % sites.length]!]!}` : ''}.example.com`
            : `10.${20 + (index % sites.length)}.${kind === 'SERVER' ? 1 : kind === 'COMPUTER' ? 6 : 0}.${(index % 240) + 10}`,
        importance: kind === 'SERVICE' ? importance : kind === 'NETWORK_DEVICE' ? 'HIGH' : 'NORMAL',
        ownerId: rng.next() < 0.88 ? rng.pick(workers).id : undefined,
        ...(isMonitored && {
          monitor: {
            url:
              kind === 'SERVICE'
                ? `https://${host}${round ? `.${CODE[sites[round % sites.length]!]!}` : ''}.example.com/health`
                : `http://${name}.example.com/health`,
            interval: 1,
            timeout: 5,
            expected: 200,
            base: kind === 'SERVICE' ? ms : 24 + (index % 30),
            since: -rng.int(60, 400) * DAY,
            failures: [],
            gaps: [],
            slow: [],
          },
        }),
      });
    }
  }
  return list;
}

function build(plan: Plan): Workspace {
  const rng = random(plan.id);
  const members = peopleOf(plan, rng);
  const workers = members.filter(({ role }) => role !== 'VIEWER');
  const assets = plan.assets ? assetsOf(plan, workers, rng) : [];
  const services = assets.filter(({ monitor }) => monitor);
  const byName = new Map(assets.map((asset) => [asset.name, asset]));
  const drafts: (Omit<Incident, 'id'> & { responsible: string | undefined })[] = [];

  for (const trouble of plan.troubles) {
    const asset = byName.get(trouble.service);
    if (!asset?.monitor) continue;
    const { monitor } = asset;
    const from = -trouble.since;
    if (trouble.hasNoOwner) asset.ownerId = undefined;
    if (trouble.kind === 'gap') monitor.gaps.push({ from });
    else if (trouble.kind === 'paused') monitor.pausedAt = from;
    else if (trouble.kind === 'slow') monitor.slow.push({ from, factor: trouble.factor ?? 2 });
    else {
      const to = trouble.back === undefined ? undefined : -trouble.back;
      const problem = trouble.problem ?? 'HTTP 503';
      monitor.failures.push({ from, to, problem });
      if (trouble.since < 2) continue;
      const openedAt = from + 2;
      const who = trouble.taken?.[0];
      const by = who === 'me' ? ME : who === undefined ? undefined : `p${who}`;
      drafts.push({
        assetId: asset.id,
        problem,
        openedAt,
        ...(by && { acknowledged: { at: openedAt + trouble.taken![1], by } }),
        ...(to !== undefined && { recoveredAt: to + 1 }),
        comments:
          by && by !== ME && trouble.since > 30
            ? [
                {
                  id: `${asset.id}-c`,
                  by,
                  at: openedAt + trouble.taken![1] + 6,
                  text: rng.pick(REMARKS),
                },
              ]
            : [],
        responsible: by ?? asset.ownerId,
      });
    }
  }
  const quiet = new Set(drafts.map(({ assetId }) => assetId));
  for (let index = 0; index < plan.history && services.length > 0; index++) {
    // Some services fail again and again, as in real life.
    const asset = services[Math.floor(rng.next() ** 1.7 * services.length)]!;
    const from = -rng.int(quiet.has(asset.id) ? 2 * DAY : 500, 30 * DAY);
    const length = rng.next() < 0.75 ? rng.int(5, 55) : rng.int(60, 340);
    const problem = rng.pick(PROBLEMS);
    const isFree = asset.monitor!.failures.every(
      (span) => from > (span.to ?? 0) + 30 || from + length + 30 < span.from,
    );
    if (!isFree) continue;
    asset.monitor!.failures.push({ from, to: from + length, problem } satisfies Failure);
    if (length < 3) continue;
    const by = asset.ownerId ?? rng.pick(workers).id;
    const recoveredAt = from + length + 1;
    drafts.push({
      assetId: asset.id,
      problem,
      openedAt: from + 2,
      acknowledged: { at: from + 2 + Math.min(rng.int(1, 14), length - 3), by },
      recoveredAt,
      resolved: { at: recoveredAt + rng.int(6, 180), by, outcome: rng.pick(OUTCOMES) },
      comments: [],
      responsible: by,
    });
  }
  for (const { monitor } of services) {
    // Single failed checks, which open no incident.
    if (rng.next() < 0.3) {
      const from = -rng.int(300, 20 * DAY);
      if (monitor!.failures.every((span) => from > (span.to ?? 0) || from + 2 < span.from)) {
        monitor!.failures.push({ from, to: from + 1, problem: 'Timeout after 5 s' });
      }
    }
    if (rng.next() < 0.08) {
      const from = -rng.int(3 * DAY, 25 * DAY);
      monitor!.gaps.push({ from, to: from + rng.int(20, 240) });
    }
    monitor!.failures.sort((a, b) => b.from - a.from);
  }

  drafts.sort((a, b) => a.openedAt - b.openedAt);
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const tasks: Task[] = [];
  const add = (task: Omit<Task, 'id' | 'comments' | 'labels'> & Partial<Task>) =>
    tasks.push({ comments: [], labels: [], ...task, id: '' });
  const incidents = drafts.map(({ responsible, ...draft }, index): Incident => {
    const id = `INC-${100 + index}`;
    const { name, importance } = assetById.get(draft.assetId)!;
    const canRespond = workers.some((worker) => worker.id === responsible);
    add({
      title: `Restore ${name}`,
      kind: 'PRIMARY',
      state: draft.resolved ? 'DONE' : draft.acknowledged ? 'IN_PROGRESS' : 'TODO',
      priority: importance === 'CRITICAL' ? 'URGENT' : importance,
      assigneeId: canRespond ? responsible : undefined,
      completed: draft.resolved && { at: draft.resolved.at, by: draft.resolved.by },
      dueIn: draft.resolved ? undefined : 0,
      assetId: draft.assetId,
      incidentId: id,
      createdAt: draft.openedAt,
    });
    if (draft.resolved && rng.next() < 0.3) {
      const [title, priority, labels] = rng.pick(LATER);
      const isDone = rng.next() < 0.5;
      const worker = rng.pick(workers).id;
      add({
        title,
        priority,
        labels,
        kind: 'FOLLOW_UP',
        state: isDone ? 'DONE' : 'TODO',
        assigneeId: worker,
        completed: isDone
          ? { at: Math.min(-30, draft.resolved.at + 2 * DAY), by: worker }
          : undefined,
        dueIn: isDone ? undefined : rng.int(-3, 12),
        assetId: draft.assetId,
        incidentId: id,
        createdAt: draft.resolved.at,
      });
    }
    return { id, ...draft };
  });

  const planned = plan.tasks - tasks.filter(({ state }) => state !== 'DONE').length;
  for (let index = 0; index < planned; index++) {
    const [title, priority, labels] = PLANNED[index % PLANNED.length]!;
    const asset = rng.pick(
      assets.length > 30 ? assets.slice(0, -Math.floor(assets.length / 4)) : assets,
    );
    const chance = rng.next();
    const state = chance < 0.58 ? 'TODO' : chance < 0.78 ? 'IN_PROGRESS' : 'DONE';
    const worker = index % 11 === 3 && plan.role !== 'VIEWER' ? ME : rng.pick(workers).id;
    const createdAt = -rng.int(2, 40) * DAY;
    add({
      title: `${title}: ${asset.name}`,
      priority: index % 13 === 5 ? 'URGENT' : priority,
      labels,
      kind: 'PLANNED',
      state,
      assigneeId: state === 'TODO' && rng.next() < 0.22 ? undefined : worker,
      completed: state === 'DONE' ? { at: -rng.int(60, 9 * DAY), by: worker } : undefined,
      dueIn: rng.next() < 0.14 ? undefined : state === 'DONE' ? rng.int(-8, 2) : rng.int(-3, 21),
      assetId: asset.id,
      createdAt,
      ...(rng.next() < 0.25 && {
        comments: [
          {
            id: `c${index}`,
            by: rng.pick(workers).id,
            at: Math.min(createdAt + DAY, -90),
            text: rng.pick(REMARKS),
          },
        ],
      }),
      ...(rng.next() < 0.4 && {
        description: 'Agree on a time with the people who use it. Write down what changed.',
      }),
    });
  }
  tasks.sort((a, b) => a.createdAt - b.createdAt);
  tasks.forEach((task, index) => (task.id = `T-${index + 1}`));

  const invitations = invitationsOf(plan.invitations ?? 0, members);
  return {
    id: plan.id,
    name: plan.name,
    createdAt: -730 * DAY,
    members,
    invitations,
    assets,
    incidents: incidents.reverse(),
    tasks,
    activity: activityOf(incidents, tasks, assetById, members),
    notices: noticesOf(incidents, tasks, assetById, members),
  };
}

function invitationsOf(count: number, members: Member[]): Invitation[] {
  const manager = members.find(({ role }) => role === 'OWNER')!.id;
  const all: Omit<Invitation, 'id' | 'invitedBy'>[] = [
    { email: 'elias.lund@example.com', role: 'MEMBER', sentAt: -35, delivery: 'UNKNOWN' },
    { email: 'noor.bakker@example.com', role: 'MEMBER', sentAt: -190, delivery: 'FAILED' },
    { email: 'theo.marsh@example.com', role: 'VIEWER', sentAt: -2 * DAY, delivery: 'SENT' },
    { email: 'sofia.ricci@example.com', role: 'ADMIN', sentAt: -1, delivery: 'PENDING' },
    { email: 'iris.jansen@example.com', role: 'MEMBER', sentAt: -9 * DAY, delivery: 'SENT' },
    {
      email: 'aiko.mori@example.com',
      role: 'MEMBER',
      sentAt: -30 * DAY,
      delivery: 'SENT',
      answer: 'ACCEPTED',
    },
    {
      email: 'omar.said@example.com',
      role: 'VIEWER',
      sentAt: -14 * DAY,
      delivery: 'SENT',
      answer: 'DECLINED',
    },
    {
      email: 'old.contractor@example.com',
      role: 'MEMBER',
      sentAt: -40 * DAY,
      delivery: 'SENT',
      answer: 'REVOKED',
    },
  ];
  return all
    .slice(0, count)
    .map((entry, index) => ({ ...entry, id: `inv${index}`, invitedBy: index % 2 ? ME : manager }));
}

function activityOf(
  incidents: Incident[],
  tasks: Task[],
  assets: Map<string, Asset>,
  members: Member[],
): Activity[] {
  const list: Omit<Activity, 'id'>[] = [];
  for (const incident of incidents) {
    const { name } = assets.get(incident.assetId)!;
    const target = { screen: 'incidents', item: incident.id } as const;
    const { acknowledged, resolved, recoveredAt } = incident;
    list.push({ at: incident.openedAt, text: `${name} went down: ${incident.problem}`, target });
    if (acknowledged) list.push({ ...acknowledged, text: `acknowledged ${name}`, target });
    if (recoveredAt !== undefined) {
      list.push({
        at: recoveredAt,
        text: `${name} answers again after ${duration(outageOf(incident, 0))}`,
        target,
      });
    }
    if (resolved) list.push({ at: resolved.at, by: resolved.by, text: `resolved ${name}`, target });
  }
  for (const task of tasks) {
    if (task.kind === 'PRIMARY') continue;
    const target = { screen: 'tasks', item: task.id } as const;
    if (task.completed) list.push({ ...task.completed, text: `finished “${task.title}”`, target });
  }
  for (const { id, joinedAt } of members) {
    list.push({ at: joinedAt, by: id, text: 'joined', target: { screen: 'members', item: id } });
  }
  return list
    .filter(({ at }) => at <= 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, 400)
    .map((entry, index) => ({ ...entry, id: `a${index}` }));
}

function noticesOf(
  incidents: Incident[],
  tasks: Task[],
  assets: Map<string, Asset>,
  members: Member[],
): Notice[] {
  const list: Omit<Notice, 'id' | 'isRead'>[] = [];
  const nameOf = (id: string) => members.find((member) => member.id === id)?.name ?? 'Somebody';
  for (const incident of incidents.filter(({ resolved }) => !resolved)) {
    const { name } = assets.get(incident.assetId)!;
    const target = { screen: 'incidents', item: incident.id } as const;
    list.push({
      at: incident.openedAt,
      type: 'OUTAGE',
      title: `${name} is down`,
      text: incident.problem,
      target,
    });
    if (incident.recoveredAt !== undefined) {
      const text = 'The outcome is not written down yet';
      list.push({
        at: incident.recoveredAt,
        type: 'RECOVERY',
        title: `${name} answers again`,
        text,
        target,
      });
    }
    if (
      tasks.some(
        (task) =>
          task.incidentId === incident.id && task.kind === 'PRIMARY' && task.assigneeId === ME,
      )
    ) {
      const text = incident.problem;
      list.push({
        at: incident.openedAt,
        type: 'INCIDENT',
        title: `${name} is yours`,
        text,
        target,
      });
    }
  }
  const mine = tasks.filter(
    ({ assigneeId, state, kind }) => assigneeId === ME && state !== 'DONE' && kind !== 'PRIMARY',
  );
  mine.slice(0, 5).forEach((task, index) => {
    const target = { screen: 'tasks', item: task.id } as const;
    const by = nameOf(members.find(({ role }) => role === 'OWNER')!.id);
    if (index === 1) {
      const text = `${by}: “@Mira can you look at this before Thursday?”`;
      list.push({ at: -126, type: 'MENTION', title: 'You were mentioned', text, target });
    } else if ((task.dueIn ?? 9) <= 1) {
      list.push({
        at: -330 - index,
        type: 'DEADLINE',
        title: task.title,
        text: 'It is due soon',
        target,
      });
    } else {
      list.push({
        at: -1500 * (index + 1),
        type: 'TASK',
        title: task.title,
        text: `${by} assigned it to you`,
        target,
      });
    }
  });
  return list
    .sort((a, b) => b.at - a.at)
    .map((entry, index) => ({ ...entry, id: `n${index}`, isRead: entry.at < -200 }));
}

// ---------------------------------------------------------------------------------------------

const TROUBLES: Trouble[] = [
  { service: 'Customer portal', since: 48, problem: 'HTTP 503', taken: [1, 2] },
  { service: 'Scanner gateway', since: 9, problem: 'Timeout after 5 s', hasNoOwner: true },
  { service: 'Payroll export', since: 163, problem: 'Certificate expired', taken: ['me', 11] },
  { service: 'Customs documents', since: 1, problem: 'HTTP 500' },
  { service: 'Freight tracking', since: 214, back: 177, problem: 'HTTP 502', taken: [3, 6] },
  { service: 'Invoice archive', since: 24, kind: 'gap' },
  { service: 'Supplier portal', since: 131, kind: 'slow', factor: 3.1 },
  { service: 'Route planner', since: 42, kind: 'slow', factor: 1.8 },
  { service: 'Timesheets', since: 2 * DAY + 300, kind: 'paused' },
];
const STANDARD: Plan = {
  id: 'harbor',
  name: 'Harbor Logistics',
  role: 'ADMIN',
  people: 24,
  assets: 80,
  sites: 3,
  tasks: 46,
  history: 34,
  troubles: TROUBLES,
  invitations: 8,
};
const OUTAGE: Plan = {
  ...STANDARD,
  troubles: [
    { service: 'Customer portal', since: 19, problem: 'Connection refused', taken: [1, 2] },
    { service: 'Order import', since: 19, problem: 'Connection refused', taken: ['me', 5] },
    { service: 'Driver app API', since: 18, problem: 'Connection refused' },
    { service: 'Staff sign-in', since: 18, problem: 'Timeout after 5 s', taken: [2, 4] },
    { service: 'Scanner gateway', since: 18, problem: 'Timeout after 5 s', hasNoOwner: true },
    { service: 'Freight tracking', since: 17, back: 4, problem: 'HTTP 502', taken: [3, 3] },
    { service: 'Label printing', since: 17, problem: 'Connection refused' },
    { service: 'Dock booking', since: 16, problem: 'HTTP 503' },
    { service: 'Stock levels', since: 16, back: 6, problem: 'HTTP 503' },
    { service: 'Webmail', since: 15, problem: 'Timeout after 5 s', hasNoOwner: true },
    { service: 'Purchase orders', since: 14, problem: 'HTTP 503' },
    { service: 'Weighbridge', since: 12, problem: 'Connection refused', hasNoOwner: true },
    { service: 'Supplier portal', since: 1, problem: 'HTTP 503' },
    { service: 'Customs documents', since: 0, problem: 'HTTP 503' },
    { service: 'Invoice archive', since: 13, kind: 'gap' },
    { service: 'File exchange', since: 13, kind: 'gap' },
    { service: 'Route planner', since: 16, kind: 'slow', factor: 4.2 },
    { service: 'Rate calculator', since: 15, kind: 'slow', factor: 2.6 },
  ],
};
const LARGE: Plan = {
  ...STANDARD,
  people: 200,
  assets: 1000,
  sites: 6,
  tasks: 420,
  history: 420,
  troubles: [
    ...TROUBLES,
    { service: 'Order import Rotterdam', since: 74, problem: 'HTTP 500', taken: [5, 4] },
    { service: 'Dock booking Gdansk', since: 27, problem: 'DNS lookup failed', taken: [9, 3] },
    { service: 'Label printing Antwerp', since: 15, problem: 'Connection refused' },
    { service: 'Webmail Bremen', since: 6, problem: 'HTTP 503', hasNoOwner: true },
    {
      service: 'Stock levels Rotterdam',
      since: 380,
      back: 322,
      problem: 'HTTP 502',
      taken: [12, 9],
    },
  ],
};
const SMALL: Plan = {
  ...STANDARD,
  id: 'clinic-small',
  name: 'Fieldstone Property',
  role: 'OWNER',
  people: 5,
  assets: 10,
  sites: 1,
  tasks: 7,
  history: 4,
  invitations: 2,
  troubles: [
    { service: 'Scanner gateway', since: 12, problem: 'Timeout after 5 s', hasNoOwner: true },
    { service: 'Payroll export', since: 60, kind: 'slow', factor: 1.7 },
  ],
};
const calm = (id: string, name: string, role: Role, people: number, assets: number): Plan => ({
  ...STANDARD,
  id,
  name,
  role,
  people,
  assets,
  sites: 1,
  tasks: 6,
  history: 5,
  invitations: 0,
  troubles: [],
});
const CLINIC = calm('clinic', 'Riverside Clinic', 'OWNER', 6, 12);
const DESK = calm('desk', 'Harbor Support Desk', 'VIEWER', 9, 10);
const OTHERS = [
  calm('north', 'Northgate Schools', 'MEMBER', 12, 30),
  {
    ...calm('mill', 'Millbrook Foods', 'ADMIN', 8, 14),
    troubles: [{ service: 'Customer portal', since: 7, problem: 'HTTP 500' }],
  },
  calm('atlas', 'Atlas Print and Packaging International Holding', 'MEMBER', 14, 22),
  calm('bay', 'Bay Street Library', 'VIEWER', 4, 10),
  calm('cedar', 'Cedar Row Housing', 'MEMBER', 5, 10),
  calm('delta', 'Delta Ferries', 'ADMIN', 18, 40),
  calm('elm', 'Elmwood Theatre', 'VIEWER', 4, 10),
  calm('forge', 'Forge Street Garage', 'MEMBER', 4, 10),
  calm('green', 'Greenline Trams', 'MEMBER', 16, 34),
];
const DELETED = { ...calm('old', 'Quayside Archive', 'OWNER', 3, 10) };

export function emptyWorkspace(id: string, name: string, now: number): Workspace {
  return {
    id,
    name,
    createdAt: now,
    members: [{ ...MY_PROFILE, role: 'OWNER', joinedAt: now }],
    invitations: [],
    assets: [],
    incidents: [],
    tasks: [],
    activity: [{ id: 'created', at: now, by: ME, text: 'created the workspace' }],
    notices: [],
  };
}

/** An invitation for the person who uses the prototype. */
export interface Received {
  id: string;
  role: Role;
  from: string;
  expiresAt: number;
  workspace: Workspace;
}

export function createWorkspaces(scenario: ScenarioId): {
  workspaces: Workspace[];
  received: Received[];
} {
  const invited = build(calm('fieldstone', 'Lindqvist Studios', 'MEMBER', 7, 12));
  const received: Received[] = [
    {
      id: 'offer',
      role: 'MEMBER',
      from: 'Jonas Berg',
      expiresAt: 5 * DAY,
      workspace: {
        ...invited,
        members: invited.members.filter(({ id }) => id !== ME),
        assets: invited.assets.map((asset) =>
          asset.ownerId === ME ? { ...asset, ownerId: undefined } : asset,
        ),
        tasks: invited.tasks.map((task) =>
          task.assigneeId === ME && task.state !== 'DONE'
            ? { ...task, assigneeId: undefined }
            : task,
        ),
        notices: [],
      },
    },
  ];
  const deleted: Workspace = { ...build(DELETED), deletedAt: -4 * DAY };
  switch (scenario) {
    case 'none':
      return { workspaces: [], received };
    case 'new':
      return { workspaces: [emptyWorkspace('new', 'North Pier', 0)], received: [] };
    case 'small':
      return { workspaces: [build(SMALL)], received };
    case 'large':
      return {
        workspaces: [build(LARGE), ...[DESK, CLINIC, ...OTHERS].map(build), deleted],
        received,
      };
    case 'outage':
      return { workspaces: [build(OUTAGE), build(DESK), build(CLINIC), deleted], received };
    case 'standard':
      return { workspaces: [build(STANDARD), build(DESK), build(CLINIC), deleted], received };
  }
}
