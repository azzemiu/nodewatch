import { readAddress } from '../environment/addresses.js';
import { type Account, createAccount } from './accounts.js';
import { receiveLink } from './mailbox.js';
import { keepSecret } from './secrets.js';

/*
 * What other people do while a test looks at the page, and what a test needs before it starts.
 * Each person has a session of their own here, next to the one in the browser.
 */

export type Role = 'ADMIN' | 'MEMBER' | 'VIEWER';
export interface Workspace {
  id: string;
  name: string;
}

export interface Person extends Account {
  id: string;
  /** Sends a request as this person. */
  send: <T>(method: string, path: string, body?: object) => Promise<T>;
}

async function request<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
  const response = await fetch(readAddress('api') + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Opens the link in the email without a browser. */
export async function verifyAddress(account: Account): Promise<void> {
  const link = new URL(await receiveLink(account.email, 'verify-email'));
  await request('POST', '/auth/verify-email', { token: link.searchParams.get('token') });
}

/** Somebody with a verified address. */
export async function createPerson(firstName: string): Promise<Person> {
  const account = await createAccount(firstName);
  await verifyAddress(account);
  const { email, password } = account;
  const { accessToken, user } = await request<{ accessToken: string; user: { id: string } }>(
    'POST',
    '/auth/login',
    { email, password },
  );
  keepSecret(accessToken);
  return {
    ...account,
    id: user.id,
    send: (method, path, body) => request(method, path, body, accessToken),
  };
}

export const createWorkspace = (owner: Person, name: string): Promise<Workspace> =>
  owner.send('POST', '/workspaces', { name });

export const invite = (
  sender: Person,
  { id }: Workspace,
  { email }: Pick<Account, 'email'>,
  role: Role = 'MEMBER',
): Promise<{ id: string }> => sender.send('POST', `/workspaces/${id}/invitations`, { email, role });

/** The roles by address, as the API sees them. */
export async function readRoles(
  reader: Person,
  { id }: Workspace,
): Promise<Record<string, string>> {
  const { items } = await reader.send<{ items: { email: string; role: string }[] }>(
    'GET',
    `/workspaces/${id}/members`,
  );
  return Object.fromEntries(items.map(({ email, role }) => [email, role]));
}

/** Invites somebody, who accepts. Only the link of the email would make them an admin directly. */
export async function addMember(
  owner: Person,
  workspace: Workspace,
  person: Person,
  role: Role,
): Promise<void> {
  const first = role === 'ADMIN' ? 'MEMBER' : role;
  const invitation = await invite(owner, workspace, person, first);
  await person.send('POST', `/invitations/${invitation.id}/accept`);
  if (role !== first) {
    await owner.send('PATCH', `/workspaces/${workspace.id}/members/${person.id}`, { role });
  }
}

export const removeMember = (owner: Person, { id }: Workspace, person: Person): Promise<void> =>
  owner.send('DELETE', `/workspaces/${id}/members/${person.id}`);

export const deleteWorkspace = (owner: Person, { id, name }: Workspace): Promise<void> =>
  owner.send('POST', `/workspaces/${id}/delete`, {
    workspaceName: name,
    currentPassword: owner.password,
  });

export const restoreWorkspace = (owner: Person, { id }: Workspace): Promise<Workspace> =>
  owner.send('POST', `/deleted-workspaces/${id}/restore`, { currentPassword: owner.password });

export const transferOwnership = (
  owner: Person,
  { id, name }: Workspace,
  next: Person,
): Promise<{ role: string }> =>
  owner.send('POST', `/workspaces/${id}/transfer`, {
    userId: next.id,
    workspaceName: name,
    currentPassword: owner.password,
  });

export const readWorkspace = (
  reader: Person,
  { id }: Workspace,
): Promise<Workspace & { role: string }> => reader.send('GET', `/workspaces/${id}`);
