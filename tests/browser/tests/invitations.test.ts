import type { Page } from '@playwright/test';
import { inventPerson } from '../support/accounts.js';
import {
  addMember,
  createPerson,
  createWorkspace,
  deleteWorkspace,
  invite,
  type Person,
  readRoles,
} from '../support/api.js';
import {
  ageConfirmation,
  expireInvitation,
  loseDelivery,
  passCooldown,
} from '../support/database.js';
import { countEmails, receiveLink, waitForCooldown } from '../support/mailbox.js';
import {
  button,
  comeBack,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  field,
  fillInRegistration,
  link,
  signIn,
  signInTo,
  switcher,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const accept = (page: Page) => button(page, 'Accept');
const join = (page: Page, name: string) => button(page, `Accept the invitation to ${name}`);
const list = (page: Page) => page.getByRole('list', { name: 'Invitations' });

async function signInWithInvitation(page: Page, person: Person, url: string): Promise<void> {
  await page.goto(url);
  await link(page, 'Sign in to accept').click();
  await enterCredentials(page, person);
}

test('a new person gets from the email to the workspace', async ({ page, context }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  const nia = inventPerson('Nia');
  await invite(ann, harbor, nia);
  const url = await receiveLink(nia.email, 'invite');
  const seen: string[] = [];
  page.on('request', (request) => seen.push(request.url(), request.headers()['referer'] ?? ''));
  await page.goto(url);
  await expectTitle(page, 'Join Harbor');
  await expect(page).toHaveURL('/invite');
  await link(page, 'Create an account').click();
  await fillInRegistration(page, nia);
  await button(page, 'Create account').click();
  await expectTitle(page, 'Check your email');

  const tab = await context.newPage();
  await tab.goto(await receiveLink(nia.email, 'verify-email'));
  await button(tab, 'Verify email address').click();
  await expectTitle(tab, 'Email verified');
  await tab.close();

  // The first tab still has the invitation, although the email was opened only once.
  await link(page, 'Go to sign in').click();
  await enterCredentials(page, nia);
  await expectTitle(page, 'Join Harbor');
  await accept(page).click();
  await expectTitle(page, 'Harbor');
  await expect(page.getByText('You joined Harbor')).toBeVisible();
  await expect(switcher(page)).toContainText('Member');
  expect((await readRoles(ann, harbor))[nia.email]).toBe('MEMBER');

  // Only the first request for the page itself contains the token.
  const token = new URL(url).searchParams.get('token') ?? '';
  expect(seen.filter((address) => address.includes(token))).toEqual([url]);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(token);
  await page.goBack();
  await expect(page).not.toHaveURL(/token/);
});

test('somebody without a workspace accepts on the start page', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  const atlas = await createWorkspace(ann, 'Atlas');
  await invite(ann, harbor, bob, 'VIEWER');
  await invite(ann, atlas, bob);
  await signIn(page, bob);
  await expect(page.getByRole('heading', { name: 'You have invitations' })).toBeVisible();
  await join(page, 'Harbor').click();
  await expectTitle(page, 'Harbor');
  await expect(switcher(page)).toContainText('Viewer');

  // The other one is still there, now for somebody with a workspace.
  await switcher(page).click();
  await link(page, '1 invitation').click();
  await expectTitle(page, 'Your workspaces');
  await join(page, 'Atlas').click();
  await expectTitle(page, 'Atlas');
  expect(await readRoles(ann, harbor)).toMatchObject({ [bob.email]: 'VIEWER' });
  expect(await readRoles(ann, atlas)).toMatchObject({ [bob.email]: 'MEMBER' });
});

test('the wrong account cannot accept, and can switch', async ({ page }) => {
  const [ann, bob, eve] = [
    await createPerson('Ann'),
    await createPerson('Bob'),
    await createPerson('Eve'),
  ];
  const harbor = await createWorkspace(ann, 'Harbor');
  await invite(ann, harbor, bob);
  await signInWithInvitation(page, eve, await receiveLink(bob.email, 'invite'));
  await expect(page.getByRole('heading', { name: 'This is for another account' })).toBeVisible();
  await expect(accept(page)).toHaveCount(0);
  await button(page, 'Sign out and switch').click();
  await enterCredentials(page, bob);
  await expectTitle(page, 'Your invitations');
  await join(page, 'Harbor').click();
  await expectTitle(page, 'Harbor');
  const roles = await readRoles(ann, harbor);
  expect(roles[bob.email]).toBe('MEMBER');
  expect(roles[eve.email]).toBeUndefined();
});

test('an admin invitation needs a fresh confirmation without its link', async ({
  page,
  context,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await ageConfirmation(bob.id, 1);
  await invite(ann, harbor, bob, 'ADMIN');
  await signIn(page, bob);
  await expect(page.getByText(/Admins can change a lot/)).toBeVisible();
  await expect(join(page, 'Harbor')).toHaveCount(0);
  await waitForCooldown(bob.email, 'verify-email');
  await button(page, 'Send confirmation email').click();
  const tab = await context.newPage();
  await tab.goto(await receiveLink(bob.email, 'confirm-email'));
  await button(tab, 'Verify email address').click();
  await expectTitle(tab, 'Email verified');
  await comeBack(page);
  await join(page, 'Harbor').click();
  await expectTitle(page, 'Harbor');
  await expect(switcher(page)).toContainText('Admin');
});

test('the link itself is proof enough for an admin', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await ageConfirmation(bob.id, 400);
  await invite(ann, harbor, bob, 'ADMIN');
  await signInWithInvitation(page, bob, await receiveLink(bob.email, 'invite'));
  await accept(page).click();
  await expectTitle(page, 'Harbor');
  expect((await readRoles(ann, harbor))[bob.email]).toBe('ADMIN');
});

test('an old confirmation has to be renewed before invitations are shown', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await ageConfirmation(bob.id, 91);
  await invite(ann, harbor, bob);
  await signIn(page, bob);
  await expect(page.getByRole('heading', { name: 'Looking for an invitation?' })).toBeVisible();
  await expect(page.getByText('Harbor')).toHaveCount(0);
  await ageConfirmation(bob.id, 1);
  await comeBack(page);
  await expect(join(page, 'Harbor')).toBeVisible();
});

test('an owner invites through the dialog, and sends again with a new link', async ({
  page,
  openBrowser,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, `/w/${harbor.id}/members`);
  await button(page, 'Invite').click();
  await field(page, 'Email address').fill(` ${bob.email.toUpperCase()} `);
  await page.getByRole('radio', { name: 'Viewer' }).click();
  await button(page, 'Send invitation').click();
  await expect(page.getByText(`${bob.email} is invited`)).toBeVisible();
  await button(page, 'Show').click();
  await expect(list(page).getByText('Email handed to the mail server')).toBeVisible();
  const first = await receiveLink(bob.email, 'invite');

  // Not again at once.
  const again = page.getByRole('button', { name: `, invitation for ${bob.email}` });
  await expect(again).toContainText('Again in');
  const { items } = await ann.send<{ items: { id: string }[] }>(
    'GET',
    `/workspaces/${harbor.id}/invitations`,
  );
  await passCooldown(items[0]?.id ?? '');
  await page.reload();
  await expect(again).toContainText('Send again');
  await again.click();
  await expect(page.getByText('A new email is on its way')).toBeVisible();
  const second = await receiveLink(bob.email, 'invite', 2);
  expect(second).not.toBe(first);

  const other = await (await openBrowser()).newPage();
  await other.goto(first);
  await expectTitle(other, 'This link doesn’t work');
  await signInWithInvitation(other, bob, second);
  await accept(other).click();
  await expectTitle(other, 'Harbor');
  await expect(switcher(other)).toContainText('Viewer');
  expect((await readRoles(ann, harbor))[bob.email]).toBe('VIEWER');
});

test('an admin invites members and viewers only', async ({ page }) => {
  const [ann, ada, bob] = [
    await createPerson('Ann'),
    await createPerson('Ada'),
    await createPerson('Bob'),
  ];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, ada, 'ADMIN');
  await signInTo(page, ada, `/w/${harbor.id}/members`);
  await button(page, 'Invite').click();
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('radio', { name: 'Admin' })).toHaveCount(0);
  await field(page, 'Email address').fill(bob.email);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`${bob.email} is invited`)).toBeVisible();
  await receiveLink(bob.email, 'invite');
  await expect(invite(ada, harbor, inventPerson('Max'), 'ADMIN')).rejects.toThrow('403');
});

test('an invitation that is revoked while it is open cannot be accepted', async ({
  page,
  openBrowser,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await invite(ann, harbor, bob);
  const url = await receiveLink(bob.email, 'invite');
  await signInWithInvitation(page, bob, url);
  await expect(accept(page)).toBeVisible();

  const other = await (await openBrowser()).newPage();
  await signInTo(other, ann, `/w/${harbor.id}/members?view=invitations`);
  await button(other, `Revoke the invitation for ${bob.email}`).click();
  await button(other, 'Revoke invitation').click();
  await expect(other.getByText('No open invitations')).toBeVisible();

  await accept(page).click();
  await expectTitle(page, 'Invitation revoked');
  await page.goto(url);
  await expectTitle(page, 'Invitation revoked');
  expect((await readRoles(ann, harbor))[bob.email]).toBeUndefined();
});

test('an expired invitation is explained, and sending it again helps', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  const { id } = await invite(ann, harbor, bob);
  const url = await receiveLink(bob.email, 'invite');
  await expireInvitation(id);
  await page.goto(url);
  await expectTitle(page, 'Invitation expired');
  await signInTo(page, ann, `/w/${harbor.id}/members?view=invitations`);
  await expect(page.getByText('No open invitations')).toBeVisible();
  await page.getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Expired' }).click();
  await button(page, `Send again, invitation for ${bob.email}`).click();
  await expect(page.getByText('A new email is on its way')).toBeVisible();
  await receiveLink(bob.email, 'invite', 2);
});

test('declining removes the invitation and nothing else', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await invite(ann, harbor, bob);
  await signIn(page, bob);
  await button(page, 'Decline the invitation to Harbor').click();
  await button(page, 'Decline invitation').click();
  await expect(page.getByText('You declined the invitation to Harbor')).toBeVisible();
  await expect(join(page, 'Harbor')).toHaveCount(0);
  await expectSignedIn(page, bob);
  expect((await readRoles(ann, harbor))[bob.email]).toBeUndefined();
  await page.goto(await receiveLink(bob.email, 'invite'));
  await expectTitle(page, 'Invitation declined');
});

test('two tabs that accept at the same time lead to one membership', async ({ page, context }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await invite(ann, harbor, bob);
  const url = await receiveLink(bob.email, 'invite');
  await signInWithInvitation(page, bob, url);
  await expect(accept(page)).toBeVisible();
  const second = await context.newPage();
  await second.goto(url);
  await expect(accept(second)).toBeVisible();
  await Promise.all([accept(page).click(), accept(second).click()]);
  await expectTitle(page, 'Harbor');
  await expectTitle(second, 'Harbor');
  expect(Object.keys(await readRoles(ann, harbor))).toHaveLength(2);
});

test('an email that fails or stays uncertain is never called delivered', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, `/w/${harbor.id}/members?view=invitations`);
  await button(page, 'Invite').click();
  await field(page, 'Email address').fill(`bob-${bob.id}@rejected.test`);
  await button(page, 'Send invitation').click();
  await expect(list(page).getByText('Email not sent')).toBeVisible();

  const { id } = await invite(ann, harbor, bob);
  await receiveLink(bob.email, 'invite');
  await loseDelivery(id);
  await button(page, 'Refresh').click();
  await expect(list(page).getByText('Email not confirmed')).toBeVisible();
  await expect(page.getByText(/delivered/i)).toHaveCount(0);
  // Nothing is sent again without a click.
  expect(await countEmails(bob.email, 'invite')).toBe(1);
});

test('an invitation ends with its workspace', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await invite(ann, harbor, bob);
  await signInWithInvitation(page, bob, await receiveLink(bob.email, 'invite'));
  await expect(accept(page)).toBeVisible();
  await deleteWorkspace(ann, harbor);
  await accept(page).click();
  await expect(page.getByText('This invitation is not available any more.')).toBeVisible();
  await expect(accept(page)).toBeVisible();
});
