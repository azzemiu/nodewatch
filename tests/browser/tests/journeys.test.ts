import { inventPerson } from '../support/accounts.js';
import {
  addMember,
  createPerson,
  createWorkspace,
  invite,
  readRoles,
  restoreWorkspace,
} from '../support/api.js';
import { passCooldown } from '../support/database.js';
import {
  button,
  comeBack,
  confirmWithPassword,
  expectTitle,
  field,
  signInTo,
  switcher,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

/* Journeys through several parts of the application. Each part has its own tests as well. */

test('a member who becomes an admin can invite without signing in again', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const guest = inventPerson('Max');
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, bob, 'MEMBER');
  await signInTo(page, bob, `/w/${harbor.id}/members`);
  await expectTitle(page, 'Members');
  await expect(page.getByText(ann.email)).toHaveCount(0);
  await expect(button(page, 'Invite')).toHaveCount(0);

  await ann.send('PATCH', `/workspaces/${harbor.id}/members/${bob.id}`, { role: 'ADMIN' });
  await comeBack(page);
  await expect(switcher(page)).toContainText('Admin');
  await expect(page.getByRole('cell', { name: ann.email, exact: true })).toBeVisible();
  await button(page, 'Invite').click();
  await field(page, 'Email address').fill(guest.email);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`${guest.email} is invited`)).toBeVisible();
  const { items } = await ann.send<{ items: { email: string; role: string }[] }>(
    'GET',
    `/workspaces/${harbor.id}/invitations?status=PENDING`,
  );
  expect(items).toMatchObject([{ email: guest.email, role: 'MEMBER' }]);
});

test('somebody who left the last workspace comes back with a new invitation', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  const first = await invite(ann, harbor, bob);
  await bob.send('POST', `/invitations/${first.id}/accept`);
  await signInTo(page, bob, `/w/${harbor.id}/members`);
  await button(page, 'Leave workspace').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave workspace' }).click();
  await expectTitle(page, 'Welcome, Bob');
  expect((await readRoles(ann, harbor))[bob.email]).toBeUndefined();

  await passCooldown(first.id);
  await invite(ann, harbor, bob, 'VIEWER');
  await page.reload();
  await page.getByRole('button', { name: /^Accept.*Harbor/ }).click();
  await expectTitle(page, 'Harbor');
  await expect(switcher(page)).toContainText('Viewer');
  expect((await readRoles(ann, harbor))[bob.email]).toBe('VIEWER');
});

test('a reload while a deletion is uncertain shows what really happened', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, bob, 'MEMBER');
  await signInTo(page, ann, `/w/${harbor.id}/settings/danger-zone`);
  let sent = 0;
  // The API deletes the workspace, but the answer never arrives.
  await page.route(`**/workspaces/${harbor.id}/delete`, async (route) => {
    await route.fetch();
    sent++;
  });
  await button(page, 'Delete workspace').click();
  await confirmWithPassword(page, 'Delete workspace', { name: 'Harbor', password: ann.password });
  await expect.poll(() => sent).toBe(1);
  await page.reload();
  await expectTitle(page, 'This workspace is not available');
  await page.goto('/app/account/deleted-workspaces');
  await expect(page.getByText('Harbor', { exact: true })).toBeVisible();
  expect(sent).toBe(1);

  await restoreWorkspace(ann, harbor);
  expect(await readRoles(ann, harbor)).toEqual({ [ann.email]: 'OWNER', [bob.email]: 'MEMBER' });
});
