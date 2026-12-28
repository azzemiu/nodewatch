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

/** Invites somebody, who accepts. */
export async function addMember(
  owner: Person,
  { id }: Workspace,
  person: Person,
  role: Role,
): Promise<void> {
  const { email } = person;
  const invitation = await owner.send<{ id: string }>('POST', `/workspaces/${id}/invitations`, {
    email,
    role,
  });
  await person.send('POST', `/invitations/${invitation.id}/accept`);
}

export const removeMember = (owner: Person, { id }: Workspace, person: Person): Promise<void> =>
  owner.send('DELETE', `/workspaces/${id}/members/${person.id}`);

export const deleteWorkspace = (owner: Person, { id, name }: Workspace): Promise<void> =>
  owner.send('POST', `/workspaces/${id}/delete`, {
    workspaceName: name,
    currentPassword: owner.password,
  });
