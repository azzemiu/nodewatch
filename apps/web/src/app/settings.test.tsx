import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer, PASSWORD, workspaceId } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import type { FakePerson, FakeWorkspace } from '@/test/fake-team';
import { refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// The settings of a workspace, its ownership, deletion and recovery, with the real routes.

let server: FakeAuthServer;
let harbor: FakeWorkspace;
let bea: FakePerson;

beforeAll(() =>
  Promise.all([
    import('@/pages/login-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/pages/workspaces-page'),
    import('@/pages/overview-page'),
    import('@/pages/members-page'),
    import('@/pages/workspace-settings/general-page'),
    import('@/pages/workspace-settings/roles-page'),
    import('@/pages/workspace-settings/danger-zone-page'),
    import('@/pages/account/deleted-workspaces-page'),
    import('@/layouts/account-layout'),
    import('@/layouts/auth-layout'),
    import('@/layouts/workspace-layout'),
    import('@/layouts/workspace-settings-layout'),
    import('@/layouts/app/app-layout'),
  ]),
);
beforeEach(() => {
  stubLocks();
  stubChannels();
  server = new FakeAuthServer();
  server.verifyAll();
  harbor = server.addWorkspace('Harbor');
  bea = server.team.addMember(harbor, 'Bea Berg', 'VIEWER');
});
afterEach(() => {
  toast.dismiss();
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

const on = (method: string, rest = '') => `${method} /workspaces/${harbor.id}${rest}`;
const RENAME = () => on('PATCH');
const TRANSFER = () => on('POST', '/transfer');
const DELETE = () => on('POST', '/delete');
const RESTORE = () => `POST /deleted-workspaces/${harbor.id}/restore`;
const DELETED = '/app/account/deleted-workspaces';

function open(path = `/w/${harbor.id}/settings`) {
  server.rememberUser();
  const router = createMemoryRouter(routes, { initialEntries: ['/status', path] });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { ...view, router, address: () => router.state.location.pathname };
}
const openDanger = () => open(`/w/${harbor.id}/settings/danger-zone`);
const heading = (name: string, level = 2) => screen.findByRole('heading', { level, name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const findButton = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => fireEvent.click(await findButton(name));
const comeBack = () =>
  act(() => {
    setVisibility('hidden');
    setVisibility('visible');
  });
const nameField = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Name' });
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const dialog = async () => within(await screen.findByRole('alertdialog'));
const expectClosed = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
const isDisabled = (element: HTMLElement) => element.getAttribute('aria-disabled') === 'true';

/** Fills in the open dialog, and sends it. */
async function confirm(action: string, entries: { name?: string; password?: string } = {}) {
  const view = await dialog();
  const { name = harbor.name, password = PASSWORD } = entries;
  const field = view.queryByLabelText('Name of the workspace');
  if (field) type(field, name);
  type(view.getByLabelText('Your password'), password);
  fireEvent.click(view.getByRole('button', { name: action }));
}
async function chooseBea() {
  await press('Transfer ownership');
  fireEvent.click(await screen.findByRole('radio', { name: /Bea Berg/ }));
  await press('Continue');
  await screen.findByRole('alertdialog', { name: 'Confirm the new owner' });
}
/** An answer that arrives when the test says so. */
function delay(name: string) {
  let answer!: () => void;
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  const original = server.plan.bind(server);
  original(name, async () => {
    await waiting;
    throw new TypeError('Failed to fetch');
  });
  return () => act(async () => Promise.resolve(answer()));
}

// General

test('shows only what is known, and copies the identifier', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  open();
  expect((await nameField()).value).toBe('Harbor');
  await screen.findByText(/alex Morgan/, { selector: 'dd, dd *' });
  screen.getByText('January 1, 2026');
  await press('Copy the identifier');
  await screen.findByText('Copied');
  expect(writeText).toHaveBeenCalledWith(harbor.id);
  // The own profile already has the name of the owner.
  expect(server.requests.some(({ name }) => name.includes('/members'))).toBe(false);
});

test('a refused copy is reported', async () => {
  const writeText = () => Promise.reject(new Error('Not allowed'));
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  open();
  await press('Copy the identifier');
  await screen.findByText('Not copied. Select it instead.');
});

test('others see who owns the workspace', async () => {
  harbor.roles.set('alex', 'MEMBER').set(bea.id, 'OWNER');
  open();
  await screen.findByText('Bea Berg');
  screen.getByText('The owner and admins can change the name.');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Transfer the ownership' })).toBeNull();
});

test('a new name appears everywhere', async () => {
  harbor.roles.set('alex', 'ADMIN').set(bea.id, 'OWNER');
  open();
  const field = await nameField();
  expect(isDisabled(button('Save name'))).toBe(true);
  type(field, '  Lagoon ');
  fireEvent.submit(screen.getByRole('form', { name: 'Rename the workspace' }));
  fireEvent.submit(screen.getByRole('form', { name: 'Rename the workspace' }));
  await findButton(/^Lagoon ?Admin ?, switch workspace/);
  expect(server.count(RENAME())).toBe(1);
  expect(server.last(RENAME()).body).toEqual({ name: 'Lagoon' });
  expect((await nameField()).value).toBe('Lagoon');
  expect(isDisabled(button('Save name'))).toBe(true);
  await press(/switch workspace/);
  await screen.findByRole('link', { name: /^Lagoon/ });
  expect(screen.queryByRole('link', { name: /^Harbor/ })).toBeNull();
});

test('invalid names are not sent', async () => {
  open();
  const field = await nameField();
  type(field, '   ');
  await press('Save name');
  await screen.findByText('Enter a name for the workspace.');
  expect(document.activeElement).toBe(field);
  type(field, 'x'.repeat(61));
  await press('Save name');
  await screen.findByText('Use up to 60 characters.');
  expect(server.count(RENAME())).toBe(0);
  await press('Cancel');
  expect(field.value).toBe('Harbor');
});

test('a rename whose answer got lost is found, and not repeated', async () => {
  open();
  type(await nameField(), 'Lagoon');
  server.processAndLose(RENAME());
  await press('Save name');
  await findButton(/^Lagoon/);
  expect(server.count(RENAME())).toBe(1);
});

test('a rename that never arrived keeps the text, for the user to decide', async () => {
  open();
  type(await nameField(), 'Lagoon');
  server.plan(RENAME(), refuse);
  await press('Save name');
  await screen.findByRole('alert');
  expect((await nameField()).value).toBe('Lagoon');
  expect(server.count(RENAME())).toBe(1);
  expect(harbor.name).toBe('Harbor');
  await press('Save name');
  await findButton(/^Lagoon/);
});

test('a name that changes elsewhere does not replace what somebody types', async () => {
  open();
  type(await nameField(), 'Lagoon');
  harbor.name = 'Marina';
  comeBack();
  await screen.findByText(/has renamed the workspace to Marina/);
  expect((await nameField()).value).toBe('Lagoon');
  await press('Cancel');
  expect((await nameField()).value).toBe('Marina');
});

test('losing the permission while typing ends the editing', async () => {
  open();
  type(await nameField(), 'Lagoon');
  harbor.roles.set('alex', 'MEMBER').set(bea.id, 'OWNER');
  await press('Save name');
  await screen.findByText(/you cannot rename the workspace any more/);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(harbor.name).toBe('Harbor');
});

test('unsaved text is not lost without a question', async () => {
  const { router, address } = open();
  type(await nameField(), 'Lagoon');
  await act(() => router.navigate(-1));
  await screen.findByRole('alertdialog', { name: 'Leave without saving the name?' });
  await press('Keep editing');
  await expectClosed();
  expect(address()).toBe(`/w/${harbor.id}/settings`);
  expect((await nameField()).value).toBe('Lagoon');
  await act(() => router.navigate(-1));
  await press('Discard the change');
  await waitFor(() => expect(address()).toBe('/status'));
  expect(server.count(RENAME())).toBe(0);
});

// Roles

test('compares the roles, and takes the own one from the API', async () => {
  harbor.roles.set('alex', 'ADMIN').set(bea.id, 'OWNER');
  open(`/w/${harbor.id}/settings/roles`);
  const table = await screen.findByRole('table');
  const cells = (text: string) =>
    within(within(table).getByRole('row', { name: new RegExp(`^${text}`) }))
      .getAllByRole('cell')
      .map(({ textContent }) => textContent);
  expect(cells('Transfer the ownership')).toEqual(['Yes', 'No', 'No', 'No']);
  expect(cells('Rename the workspace')).toEqual(['Yes', 'Yes', 'No', 'No']);
  // The domain allows it, but the API of this test does not.
  expect(cells('Add, change and remove assets')).toEqual(['Yes', 'No', 'No', 'No']);
  within(table).getByRole('columnheader', { name: /You ?Admin/ });
  expect(within(table).getAllByText('Planned')).toHaveLength(5);
  screen.getByText('Managed by nobody. Changes only by a transfer of the ownership');
  expect(screen.getByRole('link', { name: 'Invitations' }).getAttribute('href')).toContain(
    'view=invitations',
  );
});

// The danger zone

test.each(['ADMIN', 'MEMBER', 'VIEWER'] as const)('a %s can only leave', async (role) => {
  harbor.roles.set('alex', role).set(bea.id, 'OWNER');
  const { address } = openDanger();
  await screen.findByText(/up to the owner, Bea Berg\./);
  expect(screen.queryByText(/Transfer ownership|Delete workspace/)).toBeNull();
  await press('Leave workspace');
  const view = await dialog();
  fireEvent.click(view.getByRole('button', { name: 'Leave workspace' }));
  await waitFor(() => expect(address()).toBe('/app/start'));
  expect(harbor.roles.has('alex')).toBe(false);
});

test('the owner learns how to leave', async () => {
  openDanger();
  await screen.findByText(/The owner cannot leave\. Transfer the ownership first/);
  expect(screen.queryByRole('button', { name: 'Leave workspace' })).toBeNull();
});

// Transferring

test('makes a viewer the owner, and takes the rights of the old one away', async () => {
  openDanger();
  await chooseBea();
  const view = await dialog();
  view.getByText(/You cannot take this back\. Only Bea Berg can return the ownership/);
  await confirm('Transfer ownership');
  await expectClosed();
  expect(server.last(TRANSFER()).body).toEqual({
    userId: bea.id,
    workspaceName: 'Harbor',
    currentPassword: PASSWORD,
  });
  expect([...harbor.roles.values()]).toEqual(['ADMIN', 'OWNER']);
  await findButton(/^Harbor ?Admin ?, switch workspace/);
  await findButton('Leave workspace');
  expect(screen.queryByRole('button', { name: /Transfer|Delete/ })).toBeNull();
  await screen.findByText('Bea Berg owns Harbor now');
});

test('nothing changes on the page before the API has confirmed the transfer', async () => {
  openDanger();
  await chooseBea();
  const answer = delay(TRANSFER());
  await confirm('Transfer ownership');
  await findButton('Transferring…');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  fireEvent.click(button('Cancel'));
  await dialog();
  // The page behind the dialog is hidden from assistive technology.
  screen.getByRole('button', { name: /^Harbor ?Owner/, hidden: true });
  await answer();
});

test('oneself is not offered, and nobody else says so', async () => {
  harbor.roles.delete(bea.id);
  openDanger();
  await press('Transfer ownership');
  await screen.findByText('You are the only member');
  expect(screen.queryByRole('radio')).toBeNull();
  await press('Continue');
  screen.getByText('You are the only member');
});

test('candidates can be searched', async () => {
  server.team.addMember(harbor, 'Carl Clay', 'ADMIN');
  openDanger();
  await press('Transfer ownership');
  await screen.findByRole('radio', { name: /Bea Berg/ });
  type(screen.getByRole('searchbox'), 'carl');
  await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(1));
  screen.getByRole('radio', { name: /Carl Clay.*carl\.clay@example\.com.*Admin/ });
});

test('somebody without a verified address cannot be chosen', async () => {
  server.unverifiedMembers.add(bea.id);
  openDanger();
  await chooseBea();
  await confirm('Transfer ownership');
  // Back at the choice, with the reason.
  await screen.findByRole('radio', { name: /Bea Berg/ });
  expect((await screen.findByRole('alert')).textContent).toMatch(/verif/i);
  expect(isDisabled(button('Continue'))).toBe(true);
  expect(harbor.roles.get('alex')).toBe('OWNER');
  // Another choice does not skip the second step.
  server.team.addMember(harbor, 'Carl Clay');
  type(screen.getByRole('searchbox'), 'carl');
  fireEvent.click(await screen.findByRole('radio', { name: /Carl Clay/ }));
  expect(screen.queryByLabelText('Your password')).toBeNull();
  await press('Continue');
  await screen.findByRole('alertdialog', { name: 'Confirm the new owner' });
});

test('a member who has left meanwhile cannot become the owner', async () => {
  openDanger();
  await chooseBea();
  harbor.roles.delete(bea.id);
  await confirm('Transfer ownership');
  await screen.findByText('You are the only member');
  expect(harbor.roles.get('alex')).toBe('OWNER');
});

test('a wrong password changes nothing, and can be corrected', async () => {
  openDanger();
  await chooseBea();
  await confirm('Transfer ownership', { password: 'wrong' });
  const field = (await dialog()).getByLabelText('Your password');
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(document.activeElement).toBe(field);
  expect(harbor.roles.get('alex')).toBe('OWNER');
  await confirm('Transfer ownership');
  await expectClosed();
  expect(harbor.roles.get(bea.id)).toBe('OWNER');
});

test('a transfer whose answer got lost is found, and not repeated', async () => {
  openDanger();
  await chooseBea();
  server.processAndLose(TRANSFER());
  await confirm('Transfer ownership');
  await expectClosed();
  await findButton(/^Harbor ?Admin/);
  expect(server.count(TRANSFER())).toBe(1);
});

test('without a connection, the result has to be checked before anything else', async () => {
  openDanger();
  await chooseBea();
  server.processAndLose(TRANSFER());
  // The list and the workspace load again by themselves, so only the member stays unknown.
  const member = on('GET', `/members/${bea.id}`);
  server.plan(member, refuse);
  await confirm('Transfer ownership');
  await findButton('Check the result');
  expect(screen.queryByLabelText('Your password')).toBeNull();
  await press('Check the result');
  await expectClosed();
  await findButton(/^Harbor ?Admin/);
  expect(server.count(TRANSFER())).toBe(1);
});

test('a second tab that is too late learns that it is not the owner any more', async () => {
  openDanger();
  await chooseBea();
  harbor.roles.set('alex', 'ADMIN').set(bea.id, 'OWNER');
  await confirm('Transfer ownership');
  await screen.findByText('Only the owner can transfer the ownership.');
  expect(screen.queryByLabelText('Your password')).toBeNull();
  await press('Close');
  await expectClosed();
  expect(screen.queryByRole('button', { name: 'Transfer ownership' })).toBeNull();
});

test('after too many attempts, the dialog waits', async () => {
  openDanger();
  await chooseBea();
  server.plan(TRANSFER(), () => apiError(429, 'RATE_LIMITED', { 'Retry-After': '120' }));
  await confirm('Transfer ownership');
  await screen.findByText('Too many attempts. Try again in 2 minutes.');
  await confirm('Transfer ownership');
  expect(server.count(TRANSFER())).toBe(1);
});

// Deleting

test('needs the exact name and the password', async () => {
  openDanger();
  await press('Delete workspace');
  await confirm('Delete workspace', { name: 'harbor', password: '' });
  await screen.findByText('This does not match. Capital letters count.');
  screen.getByText('Enter your password.');
  expect(server.count(DELETE())).toBe(0);
  await confirm('Delete workspace', { password: 'wrong' });
  await waitFor(() => expect(server.count(DELETE())).toBe(1));
  expect(harbor.deletedAt).toBeUndefined();
});

test('deletes the workspace, forgets it, and leads to the one that is left', async () => {
  server.addWorkspace('Atlas');
  const { address, router } = openDanger();
  await press('Delete workspace');
  await confirm('Delete workspace');
  await waitFor(() => expect(address()).toBe(`/w/${workspaceId(2)}`));
  await heading('Atlas', 1);
  expect(localStorage.getItem('nodewatch-last-workspace')).not.toContain(harbor.id);
  await screen.findByText('Harbor was deleted');
  await screen.findByText(/You can restore it until/);
  // The way back shows nothing.
  await act(() => router.navigate(`/w/${harbor.id}/settings`));
  await heading('This workspace is not available', 1);
});

test('the last workspace leads to the start page, and from there to the recovery', async () => {
  const { address } = openDanger();
  await press('Delete workspace');
  await confirm('Delete workspace');
  await waitFor(() => expect(address()).toBe('/app/start'));
  fireEvent.click(await screen.findByRole('link', { name: 'deleted workspaces' }));
  await findButton('Restore Harbor');
});

test('a deletion whose answer got lost is found, and not repeated', async () => {
  const { address } = openDanger();
  await press('Delete workspace');
  server.processAndLose(DELETE());
  await confirm('Delete workspace');
  await waitFor(() => expect(address()).toBe('/app/start'));
  expect(server.count(DELETE())).toBe(1);
});

test('a name that changed meanwhile has to be entered again', async () => {
  openDanger();
  await press('Delete workspace');
  harbor.name = 'Marina';
  await confirm('Delete workspace', { name: 'Harbor' });
  await screen.findByRole('alertdialog', { name: 'Delete Marina?' });
  expect(harbor.deletedAt).toBeUndefined();
  await confirm('Delete workspace');
  await waitFor(() => expect(harbor.deletedAt).toBeDefined());
});

test('entries never survive the dialog', async () => {
  const { container } = openDanger();
  await press('Delete workspace');
  const view = await dialog();
  const field = view.getByLabelText<HTMLInputElement>('Your password');
  type(field, PASSWORD);
  fireEvent.click(view.getByRole('button', { name: 'Cancel' }));
  expect(field.value).toBe('');
  await expectClosed();
  await press('Delete workspace');
  expect((await dialog()).getByLabelText<HTMLInputElement>('Your password').value).toBe('');
  expect(container.ownerDocument.body.innerHTML).not.toContain('Ünicode');
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Ünicode');
});

test('held keys do not send the form again', async () => {
  openDanger();
  await press('Delete workspace');
  const field = (await dialog()).getByLabelText('Your password');
  expect(fireEvent.keyDown(field, { key: 'Enter', repeat: true })).toBe(false);
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
});

// Restoring

function deleteHarbor(days = 30) {
  harbor.deletedAt = '2026-01-01T12:00:00.000Z';
  harbor.restorableUntil = new Date(Date.now() + days * 86_400_000 + 60_000).toISOString();
}

test('restores a workspace, also without any other', async () => {
  deleteHarbor(3);
  const invitation = server.team.invite(harbor, 'new@example.com', { status: 'REVOKED' });
  open(DELETED);
  await screen.findByText(/3 days left/);
  await press('Restore Harbor');
  (await dialog()).getByText(/stay revoked/);
  await confirm('Restore workspace');
  await screen.findByText(/Harbor is active again/);
  await screen.findByText('Nothing to restore');
  expect(invitation.status).toBe('REVOKED');
  fireEvent.click(screen.getByRole('link', { name: 'Open workspace' }));
  await heading('Harbor', 1);
  button(/^Harbor ?Owner/);
});

test('others do not see the deleted workspace', async () => {
  deleteHarbor();
  harbor.roles.set('alex', 'ADMIN').set(bea.id, 'OWNER');
  open(DELETED);
  await screen.findByText('Nothing to restore');
  expect(document.body.textContent).not.toContain('Harbor');
});

test('a wrong password does not restore', async () => {
  deleteHarbor();
  open(DELETED);
  await press('Restore Harbor');
  await confirm('Restore workspace', { password: 'wrong' });
  const field = (await dialog()).getByLabelText('Your password');
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(harbor.deletedAt).toBeDefined();
});

test('the API decides when it is too late', async () => {
  deleteHarbor();
  open(DELETED);
  await press('Restore Harbor');
  harbor.restorableUntil = '2026-01-31T12:00:00.000Z';
  await confirm('Restore workspace');
  expect((await screen.findByRole('alert')).textContent).toMatch(/over/);
  await screen.findByText('Nothing to restore');
  expect(harbor.deletedAt).toBeDefined();
});

test('a workspace that another tab has restored counts as restored', async () => {
  deleteHarbor();
  open(DELETED);
  await press('Restore Harbor');
  harbor.deletedAt = undefined;
  await confirm('Restore workspace');
  await screen.findByText(/Harbor is active again/);
});

test('a restoration whose answer got lost is found, and not repeated', async () => {
  deleteHarbor();
  open(DELETED);
  await press('Restore Harbor');
  server.processAndLose(RESTORE());
  await confirm('Restore workspace');
  await screen.findByText(/Harbor is active again/);
  expect(server.count(RESTORE())).toBe(1);
});

test('an unknown restoration stays unknown when the dialog closes', async () => {
  deleteHarbor();
  open(DELETED);
  await press('Restore Harbor');
  server.plan(RESTORE(), refuse);
  server.plan(on('GET'), refuse);
  await confirm('Restore workspace');
  await findButton('Check the result');
  await press('Close');
  await expectClosed();
  await press('Restore Harbor');
  await press('Check the result');
  // It never arrived, so the user may try again.
  await waitFor(() => expect(screen.queryByLabelText('Your password')).not.toBeNull());
  await screen.findByText(/nothing has changed/i);
  expect(server.count(RESTORE())).toBe(1);
  await confirm('Restore workspace');
  await screen.findByText(/Harbor is active again/);
});
