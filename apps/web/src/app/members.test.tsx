import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { api } from '@/lib/api/api';
import { AuthSession } from '@/lib/auth/auth-session';
import { apiError, FakeAuthServer, PASSWORD } from '@/test/fake-auth-server';
import { removeLocks, setVisibility, stubChannels, stubLocks } from '@/test/fake-browser';
import { type FakeWorkspace, personId } from '@/test/fake-team';
import { json, refuse } from '@/test/mock-api';
import { App } from './app';
import { routes } from './router/routes';

// Members and the invitations of a workspace, with the real routes and a fake API.

let server: FakeAuthServer;
let harbor: FakeWorkspace;
let otherTab: AuthSession;

beforeAll(() =>
  Promise.all([
    import('@/pages/login-page'),
    import('@/pages/app-entry-page'),
    import('@/pages/start-page'),
    import('@/pages/workspaces-page'),
    import('@/pages/overview-page'),
    import('@/pages/members-page'),
    import('@/layouts/auth-layout'),
    import('@/layouts/workspace-layout'),
    import('@/layouts/app/app-layout'),
  ]),
);
beforeEach(() => {
  stubLocks();
  stubChannels();
  server = new FakeAuthServer();
  server.verifyAll();
  harbor = server.addWorkspace('Harbor');
  otherTab = new AuthSession(api);
});
afterEach(() => {
  otherTab.stop();
  toast.dismiss();
  removeLocks();
  expect(server.reusedTokens).toBe(0);
});

const LIST = () => `GET /workspaces/${harbor.id}/members`;
const member = (method: string, id: string) => `${method} /workspaces/${harbor.id}/members/${id}`;
const INVITATIONS = () => `GET /workspaces/${harbor.id}/invitations?status=PENDING`;
const INVITE = () => `POST /workspaces/${harbor.id}/invitations`;

function open(path = `/w/${harbor.id}/members`) {
  server.rememberUser();
  const router = createMemoryRouter(routes, { initialEntries: ['/status', path] });
  const view = render(
    <StrictMode>
      <App router={router} session={new AuthSession(api)} />
    </StrictMode>,
  );
  return { ...view, router, address: () => router.state.location.pathname };
}
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const comeBack = () =>
  act(() => {
    setVisibility('hidden');
    setVisibility('visible');
  });
const names = () =>
  within(screen.getByRole('table', { name: 'Members' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelector('[data-member]')?.textContent);
const search = (text: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
async function choose(name: string, action: string) {
  const trigger = await screen.findByRole('button', { name: `Actions for ${name}` });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: action }));
}
async function inviteDialog() {
  fireEvent.click(await screen.findByRole('button', { name: 'Invite' }));
  return within(await screen.findByRole('dialog', { name: 'Invite to Harbor' }));
}
/** A page that has lost its data must not ask for it again and again. */
async function expectSilence() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  const before = server.requests.length;
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(server.requests).toHaveLength(before);
}
/** An answer that arrives when the test says so. */
function delay(name: string, body: () => Response) {
  let answer!: () => void;
  server.plan(name, () => new Promise((resolve) => (answer = () => resolve(body()))));
  return () => act(async () => Promise.resolve(answer()));
}

// The list

test('shows who has access, with the own membership and only what is known', async () => {
  server.team.addMember(harbor, 'Bea Berg', 'ADMIN');
  open();
  await title('Members');
  await screen.findByText('Bea Berg');
  expect(names()).toEqual(['alex Morgan (you)', 'Bea Berg']);
  const table = screen.getByRole('table', { name: 'Members' });
  expect(table.textContent).toContain('bea.berg@example.com');
  expect(table.textContent).toContain('January 1, 2026');
  expect(table.textContent).not.toMatch(/online|active|last seen/i);
  expect(screen.getByRole('link', { name: 'Members' }).getAttribute('aria-current')).toBe('page');
});

test.each(['MEMBER', 'VIEWER'] as const)('a %s sees names, and nothing to manage', async (role) => {
  harbor.roles.set('alex', role);
  const { id } = server.team.addMember(harbor, 'Bea Berg', 'OWNER');
  open(`/w/${harbor.id}/members?view=invitations&member=${id}`);
  await screen.findByRole('dialog', { name: 'Bea Berg' });
  expect(document.body.innerHTML).not.toContain('bea.berg@');
  expect(screen.queryByText('Email')).toBeNull();
  expect(screen.queryByRole('tab')).toBeNull();
  expect(screen.queryByText('Invite')).toBeNull();
  expect(screen.queryByText('Change role')).toBeNull();
  expect(screen.queryByLabelText('Actions for Bea Berg')).toBeNull();
  expect(document.querySelector('input[type=search]')?.getAttribute('placeholder')).toBe(
    'Search names',
  );
  expect(server.requests.some(({ name }) => name.includes('invitations?'))).toBe(false);
});

test('an admin manages members and viewers, and neither admins nor the owner', async () => {
  harbor.roles.set('alex', 'ADMIN');
  server.team.addMember(harbor, 'Otto Owner', 'OWNER');
  server.team.addMember(harbor, 'Ada Admin', 'ADMIN');
  server.team.addMember(harbor, 'Mia Member', 'MEMBER');
  open();
  await screen.findByLabelText('Actions for Mia Member');
  expect(screen.queryByLabelText('Actions for Otto Owner')).toBeNull();
  expect(screen.queryByLabelText('Actions for Ada Admin')).toBeNull();
  await choose('Mia Member', 'Change role');
  const dialog = within(await screen.findByRole('dialog', { name: /Change the role/ }));
  expect(dialog.getAllByRole('radio').map((one) => one.getAttribute('value'))).toEqual([
    'MEMBER',
    'VIEWER',
  ]);
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  const invite = await inviteDialog();
  expect(invite.queryByRole('radio', { name: 'Admin' })).toBeNull();
});

test('a workspace with one member offers an invitation', async () => {
  open();
  await screen.findByText('Nobody else is here yet');
  click('Invite somebody');
  await screen.findByRole('dialog', { name: 'Invite to Harbor' });
});

test('a failed list is no empty one, and can be repeated', async () => {
  server.plan(LIST(), () => apiError(500, 'INTERNAL_ERROR'));
  open();
  await screen.findByText('The members could not be loaded');
  expect(screen.queryByText('Nobody matches')).toBeNull();
  click('Try again');
  await screen.findByText('alex Morgan');
});

test('fast typing sends one request, and clearing brings everybody back at once', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  server.team.addMember(harbor, 'Zoë 山田');
  open();
  await screen.findByText('Bea Berg');
  for (const text of ['z', 'zo', 'zoë', 'zoë 山']) search(text);
  await waitFor(() => expect(names()).toEqual(['Zoë 山田']));
  const searches = server.requests.filter(({ name }) => name.includes('search='));
  expect(searches).toHaveLength(1);
  screen.getByText('1 found');
  search('nobody & co. 100%?');
  await screen.findByText('Nobody matches');
  expect(server.requests.at(-1)?.name).toContain('search=nobody+%26+co.+100%25%3F');
  const before = server.requests.length;
  click('Clear the filters');
  await waitFor(() => expect(names()).toHaveLength(3));
  expect(server.requests).toHaveLength(before);
});

test('a late answer of an earlier search changes nothing', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  server.team.addMember(harbor, 'Carl Clay');
  open();
  await screen.findByText('Bea Berg');
  const first = `${LIST()}?search=bea`;
  const late = delay(first, () => json({ items: [], nextCursor: null }));
  search('bea');
  await waitFor(() => expect(server.count(first)).toBe(1));
  search('carl');
  await waitFor(() => expect(names()).toEqual(['Carl Clay']));
  expect(server.last(first).init.signal?.aborted).toBe(true);
  await late();
  expect(names()).toEqual(['Carl Clay']);
});

test('text that the API would reject is not sent', async () => {
  open();
  await screen.findByText('alex Morgan');
  const before = server.requests.length;
  search('x'.repeat(101));
  await screen.findByText('Use up to 100 characters.');
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(server.requests).toHaveLength(before);
});

test('more members load on request, once each, and a failure keeps the others', async () => {
  server.team.pageSize = 2;
  for (const name of ['Bea B', 'Carl C', 'Dora D', 'Emil E']) server.team.addMember(harbor, name);
  open();
  await screen.findByText('Bea B');
  expect(names()).toHaveLength(2);
  const next = `${LIST()}?cursor=2`;
  server.plan(next, () => apiError(500, 'INTERNAL_ERROR'));
  click('Show more members');
  await screen.findByText('Something went wrong. Try again later.');
  expect(names()).toHaveLength(2);
  // Somebody who was renamed meanwhile is on both pages.
  server.plan(next, () =>
    json({
      items: [
        {
          userId: personId(1),
          firstName: 'Cea',
          lastName: 'B',
          email: null,
          role: 'MEMBER',
          joinedAt: '2026-01-01T12:00:00.000Z',
        },
      ],
      nextCursor: '4',
    }),
  );
  click('Try again');
  await waitFor(() => expect(names()).toEqual(['alex Morgan (you)', 'Cea B']));
  click('Show more members');
  await waitFor(() => expect(names()).toHaveLength(3));
  expect(screen.queryByText('Show more members')).toBeNull();
});

test('switching the workspace while members load shows nothing of the first one', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  const atlas = server.addWorkspace('Atlas', 'VIEWER');
  const late = delay(LIST(), () => json({ items: [], nextCursor: null }));
  const { router } = open();
  await waitFor(() => expect(server.count(LIST())).toBe(1));
  await act(() => router.navigate(`/w/${atlas.id}/members`));
  await screen.findByText('Everybody who has access to Atlas.');
  await waitFor(() => expect(names()).toEqual(['alex Morgan (you)']));
  await late();
  expect(names()).toEqual(['alex Morgan (you)']);
  expect(server.last(LIST()).init.signal?.aborted).toBe(true);
  expect(screen.getByRole('main').textContent).not.toMatch(/Harbor|Bea/);
});

// Details

test('details open beside the list, and closing keeps the search and gives the focus back', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  server.team.addMember(harbor, 'Carl Clay');
  const { router } = open();
  await screen.findByText('Carl Clay');
  search('bea');
  await waitFor(() => expect(names()).toEqual(['Bea Berg']));
  click('Bea Berg');
  const panel = within(await screen.findByRole('dialog', { name: 'Bea Berg' }));
  panel.getByText('bea.berg@example.com');
  panel.getByText(/Works on incidents/);
  expect(router.state.location.search).toBe(`?member=${bea.id}`);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.state.location.search).toBe('');
  expect(names()).toEqual(['Bea Berg']);
  await waitFor(() => expect(document.activeElement).toBe(button('Bea Berg')));
  // The address is enough, also for somebody who is not in the loaded rows.
  await act(() => router.navigate(`?member=${personId(2)}`));
  await screen.findByRole('dialog', { name: 'Carl Clay' });
});

test('details have one place in the history, however often somebody closes them', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  const { router, address } = open(`/w/${harbor.id}`);
  await title('Harbor');
  const navigation = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(navigation.getByRole('link', { name: 'Members' }));
  await screen.findByText('Bea Berg');
  click('Bea Berg');
  await screen.findByRole('dialog', { name: 'Bea Berg' });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() => expect(router.state.location.search).toBe(''));
  expect(address()).toBe(`/w/${harbor.id}/members`);
  await act(() => router.navigate(1));
  expect(router.state.location.search).toBe(`?member=${bea.id}`);
  await act(() => router.navigate(-1));
  await act(() => router.navigate(-1));
  await title('Harbor');
});

test('a member who is removed while their details are open disappears', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  open(`/w/${harbor.id}/members?member=${bea.id}`);
  await screen.findByRole('dialog', { name: 'Bea Berg' });
  harbor.roles.delete(bea.id);
  comeBack();
  await screen.findByText('Not a member any more');
  expect(screen.queryByText('bea.berg@example.com')).toBeNull();
  click('Back to the list');
  await waitFor(() => expect(names()).toEqual(['alex Morgan (you)']));
});

test('an unknown member and a damaged address do no harm', async () => {
  open(`/w/${harbor.id}/members?member=${personId(9)}`);
  await screen.findByText('Not a member any more');
  click('Back to the list');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

// Roles

test('a new role applies after the API has confirmed it, and says what it costs', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  server.team.unassigned = { unassignedTasks: 2, assetsWithoutOwner: 1 };
  open();
  await choose('Bea Berg', 'Change role');
  const dialog = within(await screen.findByRole('dialog', { name: 'Change the role of Bea Berg' }));
  const submit = dialog.getByRole('button', { name: 'Change role' });
  expect(submit.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(submit);
  fireEvent.click(dialog.getByRole('radio', { name: 'Viewer' }));
  dialog.getByText(/unfinished tasks and all of their assets/);
  const patch = member('PATCH', bea.id);
  expect(server.count(patch)).toBe(0);
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(within(screen.getByRole('table', { hidden: true })).queryByText('Viewer')).toBeNull();
  await screen.findByText('Bea Berg is Viewer now');
  screen.getByText('2 tasks and 1 asset have nobody responsible now.');
  expect(server.count(patch)).toBe(1);
  expect(server.last(patch).body).toEqual({ role: 'VIEWER' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  within(screen.getByRole('table')).getAllByText('Viewer');
  await waitFor(() => expect(document.activeElement).toBe(button('Actions for Bea Berg')));
});

test('an admin who was demoted meanwhile changes nothing, and loses the controls', async () => {
  harbor.roles.set('alex', 'ADMIN');
  const bea = server.team.addMember(harbor, 'Bea Berg');
  open();
  await choose('Bea Berg', 'Change role');
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(dialog.getByRole('radio', { name: 'Viewer' }));
  harbor.roles.set('alex', 'MEMBER');
  fireEvent.click(dialog.getByRole('button', { name: 'Change role' }));
  await dialog.findByText('Your role in this workspace does not allow this.');
  expect(harbor.roles.get(bea.id)).toBe('MEMBER');
  // Addresses must not stay, neither on the page nor in what was loaded before.
  await waitFor(() => expect(document.body.innerHTML).not.toContain('bea.berg@'));
  expect(dialog.queryByRole('radio')).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByLabelText('Actions for Bea Berg')).toBeNull();
  expect(screen.queryByText('Invite')).toBeNull();
});

test('after a lost answer, the page finds out whether the role has changed', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  open();
  const patch = member('PATCH', bea.id);
  const change = async (role: string) => {
    await choose('Bea Berg', 'Change role');
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.click(dialog.getByRole('radio', { name: role }));
    fireEvent.click(dialog.getByRole('button', { name: 'Change role' }));
    return dialog;
  };
  server.processAndLose(patch);
  await change('Admin');
  await screen.findByText('Bea Berg is Admin now');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  server.plan(patch, refuse);
  const dialog = await change('Viewer');
  await dialog.findByText(/answer of the server got lost, and nothing has changed/);
  expect(server.count(patch)).toBe(2);
});

// Removing

test('removing asks first, names the consequences and is sent once', async () => {
  const bea = server.team.addMember(harbor, 'Bea Berg');
  server.team.unassigned = { unassignedTasks: 1, assetsWithoutOwner: 0 };
  open(`/w/${harbor.id}/members?member=${bea.id}`);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove from workspace' }));
  const dialog = within(
    await screen.findByRole('alertdialog', { name: 'Remove Bea Berg from Harbor?' }),
  );
  dialog.getByText(/lose access at once/);
  dialog.getByText(/account and their other workspaces stay/);
  const remove = member('DELETE', bea.id);
  expect(server.count(remove)).toBe(0);
  const submit = dialog.getByRole('button', { name: 'Remove member' });
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByText('Bea Berg was removed');
  screen.getByText('1 task has nobody responsible now.');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(names()).toEqual(['alex Morgan (you)']);
  expect(server.count(remove)).toBe(1);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')));
});

test('cancelling removes nobody', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  open();
  await choose('Bea Berg', 'Remove from workspace');
  const dialog = within(await screen.findByRole('alertdialog'));
  // The safe choice has the focus.
  await waitFor(() =>
    expect(document.activeElement).toBe(dialog.getByRole('button', { name: 'Cancel' })),
  );
  fireEvent.click(document.activeElement!);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(names()).toHaveLength(2);
  await waitFor(() => expect(document.activeElement).toBe(button('Actions for Bea Berg')));
});

test('somebody who became an admin meanwhile, or was removed already, is handled', async () => {
  harbor.roles.set('alex', 'ADMIN');
  const bea = server.team.addMember(harbor, 'Bea Berg');
  open();
  await choose('Bea Berg', 'Remove from workspace');
  const dialog = within(await screen.findByRole('alertdialog'));
  harbor.roles.set(bea.id, 'ADMIN');
  fireEvent.click(dialog.getByRole('button', { name: 'Remove member' }));
  await dialog.findByText('Your role in this workspace does not allow this.');
  harbor.roles.delete(bea.id);
  fireEvent.click(dialog.getByRole('button', { name: 'Remove member' }));
  await screen.findByText('Bea Berg was not a member any more');
  await waitFor(() => expect(names()).toEqual(['alex Morgan (you)']));
});

test('a workspace that is deleted during a removal closes', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  open();
  await choose('Bea Berg', 'Remove from workspace');
  const dialog = within(await screen.findByRole('alertdialog'));
  harbor.roles.clear();
  fireEvent.click(dialog.getByRole('button', { name: 'Remove member' }));
  await title('This workspace is not available');
  expect(document.body.textContent).not.toMatch(/Bea Berg|Harbor/);
  await expectSilence();
});

// Leaving

test('leaving leads to the workspace that is left, and nothing of the other one stays', async () => {
  harbor.roles.set('alex', 'MEMBER');
  server.team.addMember(harbor, 'Bea Berg', 'OWNER');
  server.addWorkspace('Atlas');
  const { address, router } = open();
  await screen.findByText('Bea Berg');
  click('Leave workspace');
  const dialog = within(await screen.findByRole('alertdialog', { name: 'Leave Harbor?' }));
  dialog.getByText(/need a new invitation/);
  fireEvent.click(dialog.getByRole('button', { name: 'Leave workspace' }));
  await title('Atlas');
  await screen.findByText('You left Harbor');
  await expectSilence();
  expect(address()).not.toContain(harbor.id);
  expect(localStorage.getItem('nodewatch-last-workspace')).not.toContain(harbor.id);
  await act(() => router.navigate(`/w/${harbor.id}/members`));
  await title('This workspace is not available');
  expect(document.body.textContent).not.toContain('Bea Berg');
});

test('leaving the last workspace leads to the start page', async () => {
  harbor.roles.set('alex', 'VIEWER');
  server.team.addMember(harbor, 'Bea Berg', 'OWNER');
  open();
  // The own row has the action as well.
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Actions for you' }), {
    key: 'Enter',
  });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Leave workspace' }));
  server.processAndLose(`POST /workspaces/${harbor.id}/leave`);
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave workspace' }),
  );
  await title('Welcome, alex');
  await expectSilence();
  expect(localStorage.getItem('nodewatch-last-workspace')).toBeNull();
  expect(server.count(`POST /workspaces/${harbor.id}/leave`)).toBe(1);
});

test('the owner learns why leaving is not possible', async () => {
  open();
  await title('Members');
  click('Leave workspace');
  const dialog = within(await screen.findByRole('alertdialog', { name: 'You own Harbor' }));
  dialog.getByText(/hand the ownership to another member/);
  expect(dialog.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Close']);
});

// Inviting

test('an invitation is created, and only the list says what happens to its email', async () => {
  open();
  const dialog = await inviteDialog();
  dialog.getByText(/Sees everything and changes nothing/);
  const field = dialog.getByLabelText('Email address');
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: '  New@Example.com ' } });
  fireEvent.click(dialog.getByRole('radio', { name: 'Viewer' }));
  const form = dialog.getByRole('form', { name: 'Invite somebody' });
  fireEvent.submit(form);
  fireEvent.submit(form);
  await screen.findByText('new@example.com is invited');
  expect(document.body.textContent).not.toMatch(/delivered|received/i);
  expect(server.count(INVITE())).toBe(1);
  expect(server.last(INVITE()).body).toEqual({ email: 'New@Example.com', role: 'VIEWER' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  click('Show');
  const list = within(await screen.findByRole('list', { name: 'Invitations' }));
  list.getByText('new@example.com');
  list.getByText(/^Open, ends on/);
  list.getByText('Email waits to be sent');
  // Looks again by itself, and stops when it is known.
  await list.findByText('Email handed to the mail server', undefined, { timeout: 3_000 });
  const before = server.count(INVITATIONS());
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  expect(server.count(INVITATIONS())).toBe(before);
});

test.each([
  ['', 'Enter an email address.'],
  ['nobody', 'Use the form name@example.com.'],
])('the address %j is not sent', async (email, text) => {
  open();
  const dialog = await inviteDialog();
  fireEvent.change(dialog.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.submit(dialog.getByRole('form'));
  await dialog.findByText(text);
  expect(server.count(INVITE())).toBe(0);
});

test.each([
  [409, 'ALREADY_MEMBER', {}, 'This person is already a member of this workspace.'],
  [409, 'INVITATION_PENDING', {}, 'There is already an open invitation for this address.'],
  [409, 'MEMBER_LIMIT_REACHED', {}, /^This workspace is full/],
  [429, 'INVITATION_RECENTLY_SENT', { 'Retry-After': '30' }, /a moment ago. Try again in less/],
  [429, 'INVITATION_RECIPIENT_LIMIT', {}, /Try again tomorrow/],
  [429, 'RATE_LIMITED', { 'Retry-After': '120' }, 'Too many attempts. Try again in 2 minutes.'],
  [403, 'PERMISSION_DENIED', {}, 'Your role in this workspace does not allow this.'],
])('the reason %i %s is explained, and the entry stays', async (status, code, headers, text) => {
  open();
  const dialog = await inviteDialog();
  const field = dialog.getByLabelText<HTMLInputElement>('Email address');
  fireEvent.change(field, { target: { value: 'new@example.com' } });
  server.plan(INVITE(), () => apiError(status, code, headers));
  fireEvent.submit(dialog.getByRole('form'));
  await dialog.findByText(text);
  expect(field.value).toBe('new@example.com');
  expect(document.activeElement).toBe(field);
});

test('when the answer to an invitation is lost, it is found and not sent twice', async () => {
  open();
  const dialog = await inviteDialog();
  fireEvent.change(dialog.getByLabelText('Email address'), {
    target: { value: 'New@example.com' },
  });
  server.processAndLose(INVITE());
  fireEvent.submit(dialog.getByRole('form'));
  await screen.findByText('new@example.com is invited');
  expect(server.count(INVITE())).toBe(1);
  expect(server.team.invitations).toHaveLength(1);
});

// Managing invitations

const openInvitations = () => open(`/w/${harbor.id}/members?view=invitations`);

test('whether an invitation is open and what its email does are separate', async () => {
  server.team.invite(harbor, 'sent@example.com');
  server.team.invite(harbor, 'failed@example.com', { delivery: 'FAILED' });
  server.team.invite(harbor, 'unknown@example.com', { delivery: 'UNKNOWN' });
  server.team.invite(harbor, 'gone@example.com', { status: 'EXPIRED', delivery: 'FAILED' });
  openInvitations();
  await screen.findByText('sent@example.com');
  expect(screen.getAllByText(/^Open, ends on/)).toHaveLength(3);
  screen.getByText('Check the address, then send it again.');
  screen.getByText(/It may have arrived. Ask before/);
  expect(screen.queryByText('gone@example.com')).toBeNull();
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Status' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: 'Expired' }));
  await screen.findByText('gone@example.com');
  // The email of a closed invitation does not matter any more.
  expect(screen.queryByText('Email not sent')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Revoke/ })).toBeNull();
  button('Send again, invitation for gone@example.com');
});

test('sending again replaces the link, then waits, and repeats nothing by itself', async () => {
  const one = server.team.invite(harbor, 'new@example.com', { delivery: 'UNKNOWN' });
  openInvitations();
  const send = await screen.findByRole('button', { name: /^Send again/ });
  const resend = `POST /workspaces/${harbor.id}/invitations/${one.id}/resend`;
  expect(server.count(resend)).toBe(0);
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByText('A new email is on its way');
  screen.getByText('The earlier link for new@example.com stopped working.');
  await waitFor(() => expect(send.textContent).toMatch(/Again in \d+ s/));
  fireEvent.click(send);
  expect(server.count(resend)).toBe(1);
});

test('revoking asks first, and one that was accepted meanwhile stays accepted', async () => {
  const one = server.team.invite(harbor, 'new@example.com');
  const two = server.team.invite(harbor, 'fast@example.com');
  openInvitations();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Revoke the invitation for new@example.com' }),
  );
  const revoke = async () =>
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Revoke invitation',
      }),
    );
  await revoke();
  await screen.findByText('The invitation for new@example.com was revoked');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(one.status).toBe('REVOKED');
  await waitFor(() => expect(screen.queryByText('new@example.com')).toBeNull());
  two.status = 'ACCEPTED';
  click('Revoke the invitation for fast@example.com');
  await revoke();
  await waitFor(() => expect(screen.queryByText('fast@example.com')).toBeNull());
  expect(two.status).toBe('ACCEPTED');
});

test('an admin sees invitations of admins without being able to change them', async () => {
  harbor.roles.set('alex', 'ADMIN');
  server.team.invite(harbor, 'boss@example.com', { role: 'ADMIN' });
  openInvitations();
  await screen.findByText('boss@example.com');
  expect(screen.queryByRole('button', { name: /boss@example.com/ })).toBeNull();
});

test('somebody who loses the permission loses the invitations', async () => {
  server.team.invite(harbor, 'new@example.com');
  openInvitations();
  await screen.findByText('new@example.com');
  harbor.roles.set('alex', 'VIEWER');
  comeBack();
  await waitFor(() => expect(document.body.innerHTML).not.toContain('new@example.com'));
  await waitFor(() => expect(names()).toEqual(['alex Morgan (you)']));
});

test('the next account sees no members and no messages of the one before', async () => {
  server.team.addMember(harbor, 'Bea Berg');
  server.addWorkspace('Lagoon', 'OWNER', 'robin');
  open();
  await choose('Bea Berg', 'Remove from workspace');
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove member' }),
  );
  await screen.findByText('Bea Berg was removed');
  act(() => otherTab.start());
  await waitFor(() => expect(otherTab.getState().status).toBe('authenticated'));
  await act(() => otherTab.signOut());
  await title('Sign in to Nodewatch');
  await act(() => otherTab.signIn({ email: 'robin@example.com', password: PASSWORD }));
  await title('Lagoon');
  expect(document.body.innerHTML).not.toMatch(/Bea|bea\.berg/);
});
