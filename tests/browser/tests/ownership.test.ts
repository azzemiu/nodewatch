import type { Page } from '@playwright/test';
import {
  addMember,
  createPerson,
  createWorkspace,
  invite,
  type Person,
  readWorkspace,
  type Role,
  removeMember,
  transferOwnership,
  type Workspace,
} from '../support/api.js';
import { forgetVerification, readStored } from '../support/database.js';
import {
  button,
  comeBack,
  confirmWithPassword,
  link,
  signInTo,
  switcher,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const danger = ({ id }: Workspace) => `/w/${id}/settings/danger-zone`;
const dialog = (page: Page) => page.getByRole('alertdialog');

async function createPair(role: Role = 'MEMBER') {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, bob, role);
  return { ann, bob, harbor };
}

/** Up to the last step of the dialog. The buttons must stay in place while the list changes. */
async function choose(page: Page, person: Person): Promise<void> {
  await button(page, 'Transfer ownership').click();
  await dialog(page).getByRole('searchbox').fill(person.firstName);
  // The rows move when the result arrives, and a click at that moment would miss.
  await expect(dialog(page).getByRole('radio')).toHaveCount(1);
  await dialog(page)
    .getByRole('radio', { name: new RegExp(person.email) })
    .click();
  await button(page, 'Continue').click();
  await expect(page.getByRole('alertdialog', { name: 'Confirm the new owner' })).toBeVisible();
}

for (const role of ['MEMBER', 'VIEWER'] as const) {
  test(`the owner hands the workspace to a ${role.toLowerCase()}`, async ({
    page,
    openBrowser,
  }) => {
    const { ann, bob, harbor } = await createPair(role);
    const nia = await createPerson('Nia');
    await invite(ann, harbor, nia, 'ADMIN');
    const other = await (await openBrowser()).newPage();
    await signInTo(other, bob, danger(harbor));
    await expect(button(other, 'Delete workspace')).toHaveCount(0);

    await signInTo(page, ann, danger(harbor));
    await choose(page, bob);
    await expect(dialog(page)).toContainText('You become an admin');
    await confirmWithPassword(page, 'Transfer ownership', {
      name: 'Harbor',
      password: ann.password,
    });
    await expect(dialog(page)).toHaveCount(0);
    await expect(switcher(page)).toContainText('Admin');
    await expect(button(page, 'Leave workspace')).toBeVisible();
    await expect(button(page, 'Delete workspace')).toHaveCount(0);
    await expect(button(page, 'Transfer ownership')).toHaveCount(0);

    const { roles, invitations } = await readStored(harbor.id);
    expect(roles).toEqual({ [ann.id]: 'ADMIN', [bob.id]: 'OWNER' });
    // An admin may not invite admins, so this one ended.
    expect(invitations.toSorted()).toEqual(['ACCEPTED', 'REVOKED']);
    await expect(transferOwnership(ann, harbor, bob)).rejects.toThrow('403');

    await comeBack(other);
    await expect(switcher(other)).toContainText('Owner');
    await expect(button(other, 'Delete workspace')).toBeVisible();
  });
}

test('a wrong password and a wrong name change nothing', async ({ page }) => {
  const { ann, bob, harbor } = await createPair();
  await signInTo(page, ann, danger(harbor));
  await choose(page, bob);
  await confirmWithPassword(page, 'Transfer ownership', {
    name: 'harbor',
    password: ann.password,
  });
  await expect(page.getByText('This does not match. Capital letters count.')).toBeVisible();
  await confirmWithPassword(page, 'Transfer ownership', {
    name: 'Harbor',
    password: `${ann.password}x`,
  });
  await expect(dialog(page).getByLabel('Your password', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  expect((await readWorkspace(ann, harbor)).role).toBe('OWNER');
});

test('members without a verified address, and former members, are rejected', async ({ page }) => {
  const { ann, bob, harbor } = await createPair();
  const cat = await createPerson('Cat');
  await addMember(ann, harbor, cat, 'MEMBER');
  await forgetVerification(bob.id);
  await signInTo(page, ann, danger(harbor));
  await choose(page, bob);
  const entries = { name: 'Harbor', password: ann.password };
  await confirmWithPassword(page, 'Transfer ownership', entries);
  await expect(dialog(page).getByRole('alert').filter({ hasText: /verif/i })).toBeVisible();

  await dialog(page).getByRole('searchbox').fill('Cat');
  await expect(dialog(page).getByRole('radio')).toHaveCount(1);
  await dialog(page).getByRole('radio', { name: /Cat/ }).click();
  await button(page, 'Continue').click();
  await removeMember(ann, harbor, cat);
  await confirmWithPassword(page, 'Transfer ownership', entries);
  await expect(
    dialog(page)
      .getByRole('alert')
      .filter({ hasText: /not a member/i }),
  ).toBeVisible();
  await expect(dialog(page).getByRole('radio', { name: /Cat/ })).toHaveCount(0);
  expect((await readWorkspace(ann, harbor)).role).toBe('OWNER');
});

test('the buttons stay in place while the search changes the list', async ({ page }) => {
  const { ann, harbor } = await createPair();
  await addMember(ann, harbor, await createPerson('Cat'), 'MEMBER');
  await signInTo(page, ann, danger(harbor));
  await button(page, 'Transfer ownership').click();
  await expect(dialog(page).getByRole('radio')).toHaveCount(2);
  // The layout, without the animation that opens the dialog.
  const place = () =>
    button(page, 'Continue').evaluate((element) => (element as HTMLElement).offsetTop);
  const before = await place();
  await dialog(page).getByRole('searchbox').fill('Bob');
  await expect(dialog(page).getByRole('radio')).toHaveCount(1);
  expect(await place()).toBe(before);
  await dialog(page).getByRole('searchbox').fill('Nobody');
  await expect(dialog(page).getByText('Nobody found')).toBeVisible();
  expect(await place()).toBe(before);
});

test('of two tabs that transfer, only the first succeeds', async ({ page, context }) => {
  const { ann, bob, harbor } = await createPair();
  const cat = await createPerson('Cat');
  await addMember(ann, harbor, cat, 'MEMBER');
  await signInTo(page, ann, danger(harbor));
  await choose(page, bob);
  const tab = await context.newPage();
  await tab.goto(danger(harbor));
  await choose(tab, cat);
  const entries = { name: 'Harbor', password: ann.password };
  await confirmWithPassword(tab, 'Transfer ownership', entries);
  await expect(switcher(tab)).toContainText('Admin');
  await confirmWithPassword(page, 'Transfer ownership', entries);
  await expect(page.getByText('Only the owner can transfer the ownership.')).toBeVisible();
  await expect(dialog(page).getByLabel('Your password', { exact: true })).toHaveCount(0);
  const { roles } = await readStored(harbor.id);
  expect(roles).toEqual({ [ann.id]: 'ADMIN', [bob.id]: 'MEMBER', [cat.id]: 'OWNER' });
});

test('a transfer whose answer gets lost is checked, and never sent twice', async ({ page }) => {
  const { ann, bob, harbor } = await createPair();
  await signInTo(page, ann, danger(harbor));
  await choose(page, bob);
  let sent = 0;
  await page.route(`**/workspaces/${harbor.id}/transfer`, async (route) => {
    sent++;
    await route.fetch();
    await route.abort();
  });
  // The first look for the result fails as well.
  await page.route(`**/members/${bob.id}`, (route) => route.abort(), { times: 1 });
  await confirmWithPassword(page, 'Transfer ownership', {
    name: 'Harbor',
    password: ann.password,
  });
  await expect(button(page, 'Check the result')).toBeVisible();
  await expect(dialog(page).getByRole('textbox')).toHaveCount(0);
  await button(page, 'Check the result').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(switcher(page)).toContainText('Admin');
  expect(sent).toBe(1);
});

test('the owner finds the way from leaving to the transfer', async ({ page }) => {
  const { ann, harbor } = await createPair();
  await signInTo(page, ann, `/w/${harbor.id}/members`);
  await button(page, 'Leave workspace').click();
  await link(page, 'Transfer the ownership').click();
  await expect(page).toHaveURL(danger(harbor));
  await expect(button(page, 'Transfer ownership')).toBeVisible();
  await expect(button(page, 'Leave workspace')).toHaveCount(0);
});
