import type { Page } from '@playwright/test';
import {
  addMember,
  createPerson,
  createWorkspace,
  deleteWorkspace,
  invite,
  readWorkspace,
  restoreWorkspace,
  type Workspace,
} from '../support/api.js';
import { ageDeletion, readStored } from '../support/database.js';
import { receiveLink } from '../support/mailbox.js';
import {
  button,
  comeBack,
  confirmWithPassword,
  expectTitle,
  link,
  signInTo,
  switcher,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const MISSING = 'This workspace is not available';
const DELETED = '/app/account/deleted-workspaces';
const danger = ({ id }: Workspace) => `/w/${id}/settings/danger-zone`;
const dialog = (page: Page) => page.getByRole('alertdialog');

test('deleting and restoring a workspace with members and an invitation', async ({
  page,
  openBrowser,
}) => {
  const [ann, bob, nia] = [
    await createPerson('Ann'),
    await createPerson('Bob'),
    await createPerson('Nia'),
  ];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, bob, 'VIEWER');
  await invite(ann, harbor, nia);
  const invitation = await receiveLink(nia.email, 'invite');
  const other = await (await openBrowser()).newPage();
  await signInTo(other, bob, `/w/${harbor.id}/members`);
  await signInTo(page, ann, danger(harbor));

  // A wrong name does nothing.
  await button(page, 'Delete workspace').click();
  await confirmWithPassword(page, 'Delete workspace', { name: 'Harbo', password: ann.password });
  await expect(page.getByText('This does not match. Capital letters count.')).toBeVisible();
  expect((await readStored(harbor.id)).isDeleted).toBe(false);
  await confirmWithPassword(page, 'Delete workspace', { name: 'Harbor', password: ann.password });

  // It was the only one.
  await expectTitle(page, 'Welcome, Ann');
  await expect(page.getByText(/You can restore it until/)).toBeVisible();
  const roles = { [ann.id]: 'OWNER', [bob.id]: 'VIEWER' };
  const stored = await readStored(harbor.id);
  expect(stored).toMatchObject({ name: 'Harbor', isDeleted: true, roles });
  expect(stored.invitations.toSorted()).toEqual(['ACCEPTED', 'REVOKED']);
  await comeBack(other);
  await expectTitle(other, MISSING);
  await expect(other.getByText(/Harbor|Ann /)).toHaveCount(0);
  await expect(readWorkspace(bob, harbor)).rejects.toThrow('404');
  await expect(readWorkspace(ann, harbor)).rejects.toThrow('404');
  await page.goBack();
  await expect(page.getByText('Harbor', { exact: true })).toHaveCount(0);
  await page.goto(danger(harbor));
  await expectTitle(page, MISSING);

  // Only the owner finds it.
  await other.goto(DELETED);
  await expect(other.getByText('Nothing to restore')).toBeVisible();
  await expect(restoreWorkspace(bob, harbor)).rejects.toThrow('404');

  await page.goto('/app/start');
  await link(page, 'deleted workspaces').click();
  await expect(page.getByText(/29 days left/)).toBeVisible();
  await button(page, 'Restore Harbor').click();
  await confirmWithPassword(page, 'Restore workspace', { password: `${ann.password}x` });
  await expect(dialog(page).getByLabel('Your password', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await confirmWithPassword(page, 'Restore workspace', { password: ann.password });
  await expect(page.getByText(/Harbor is active again/)).toBeVisible();
  await expect(page.getByText('Nothing to restore')).toBeVisible();
  await link(page, 'Open workspace').click();
  await expectTitle(page, 'Harbor');
  await expect(switcher(page)).toContainText('Owner');

  const after = await readStored(harbor.id);
  expect(after).toEqual({ ...stored, isDeleted: false });
  expect((await readWorkspace(bob, harbor)).role).toBe('VIEWER');
  await other.goto(invitation);
  await expect(other.getByRole('button', { name: /^Accept/ })).toHaveCount(0);
  await expect(other.getByText(/withdrawn|revoked/i).first()).toBeVisible();
});

test('after the recovery period, nothing can be restored', async ({ page }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await deleteWorkspace(ann, harbor);
  await ageDeletion(harbor.id, 29.5);
  await signInTo(page, ann, DELETED);
  await expect(page.getByText(/less than a day left/)).toBeVisible();
  await button(page, 'Restore Harbor').click();
  // The time runs out while the dialog is open.
  await ageDeletion(harbor.id, 31);
  await confirmWithPassword(page, 'Restore workspace', { password: ann.password });
  await expect(dialog(page).getByRole('alert').filter({ hasText: /over/ })).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(page.getByText('Nothing to restore')).toBeVisible();
  expect((await readStored(harbor.id)).isDeleted).toBe(true);
});

test('a deletion whose answer gets lost is recognized', async ({ page }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  const lagoon = await createWorkspace(ann, 'Lagoon');
  await signInTo(page, ann, danger(harbor));
  let sent = 0;
  await page.route(`**/workspaces/${harbor.id}/delete`, async (route) => {
    sent++;
    await route.fetch();
    await route.abort();
  });
  await button(page, 'Delete workspace').click();
  await confirmWithPassword(page, 'Delete workspace', { name: 'Harbor', password: ann.password });
  await expectTitle(page, 'Lagoon');
  await expect(page).toHaveURL(`/w/${lagoon.id}`);
  expect(sent).toBe(1);
  await switcher(page).click();
  await expect(page.getByRole('link', { name: /^Lagoon/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Harbor/ })).toHaveCount(0);
});

test('two tabs restore the same workspace', async ({ page, context }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await deleteWorkspace(ann, harbor);
  await signInTo(page, ann, DELETED);
  await button(page, 'Restore Harbor').click();
  const tab = await context.newPage();
  await tab.goto(DELETED);
  await button(tab, 'Restore Harbor').click();
  for (const one of [tab, page]) {
    await confirmWithPassword(one, 'Restore workspace', { password: ann.password });
    await expect(one.getByText(/Harbor is active again/)).toBeVisible();
  }
  expect((await readStored(harbor.id)).isDeleted).toBe(false);
});
