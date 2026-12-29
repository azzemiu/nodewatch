import type { Page } from '@playwright/test';
import {
  addMember,
  createPerson,
  createWorkspace,
  deleteWorkspace,
  invite,
  type Person,
  readRoles,
  type Workspace,
} from '../support/api.js';
import {
  button,
  chooseFor,
  comeBack,
  enterCredentials,
  expectTitle,
  link,
  signInTo,
  switcher,
  switchTo,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const MISSING = 'This workspace is not available';
const fullName = ({ firstName, lastName }: Person) => `${firstName} ${lastName}`;
const table = (page: Page) => page.getByRole('table', { name: 'Members' });
const rowOf = (page: Page, person: Person) =>
  table(page).getByRole('row', { name: new RegExp(fullName(person)) });
const pathOf = ({ id }: Workspace) => `/w/${id}/members`;

async function createTeam() {
  const [ann, ada, bob, vic] = [
    await createPerson('Ann'),
    await createPerson('Ada'),
    await createPerson('Bob'),
    await createPerson('Vic'),
  ];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, ada, 'ADMIN');
  await addMember(ann, harbor, bob, 'MEMBER');
  await addMember(ann, harbor, vic, 'VIEWER');
  return { ann, ada, bob, vic, harbor };
}

test('the owner finds members, opens details and comes back to the same place', async ({
  page,
}) => {
  const { ann, bob, harbor } = await createTeam();
  await signInTo(page, ann);
  await link(page, 'Members').click();
  await expectTitle(page, 'Members');
  await expect(table(page).getByRole('row')).toHaveCount(5);
  await page.getByRole('searchbox').fill(bob.email.slice(0, 9));
  await expect(table(page).getByRole('row')).toHaveCount(2);
  const opener = button(page, fullName(bob));
  await opener.click();
  const details = page.getByRole('dialog', { name: fullName(bob) });
  await expect(details.getByText(bob.email)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.getByRole('searchbox')).toHaveValue(bob.email.slice(0, 9));
  await expect(page).toHaveURL(pathOf(harbor));
  // An address in the search never becomes part of the history.
  await page.goBack();
  await expectTitle(page, 'Harbor');
});

test('the owner makes a member a viewer, who notices it', async ({ page, openBrowser }) => {
  const { ann, bob, harbor } = await createTeam();
  const other = await (await openBrowser()).newPage();
  await signInTo(other, bob);
  await expect(switcher(other)).toContainText('Member');
  await signInTo(page, ann, pathOf(harbor));
  await chooseFor(page, fullName(bob), 'Change role');
  await page.getByRole('radio', { name: 'Viewer' }).click();
  await expect(page.getByText(/unfinished tasks and all of their assets/)).toBeVisible();
  await button(page, 'Change role').click();
  await expect(page.getByText(`${fullName(bob)} is Viewer now`)).toBeVisible();
  await expect(rowOf(page, bob)).toContainText('Viewer');
  expect((await readRoles(ann, harbor))[bob.email]).toBe('VIEWER');
  await comeBack(other);
  await expect(switcher(other)).toContainText('Viewer');
});

test('an admin has no controls for admins and the owner, and the API agrees', async ({ page }) => {
  const { ann, ada, bob, vic, harbor } = await createTeam();
  await signInTo(page, ada, pathOf(harbor));
  await expect(button(page, `Actions for ${fullName(vic)}`)).toBeVisible();
  await expect(button(page, `Actions for ${fullName(ann)}`)).toHaveCount(0);
  await chooseFor(page, fullName(bob), 'Change role');
  await expect(page.getByRole('radio')).toHaveCount(2);
  await button(page, 'Cancel').click();
  for (const [person, role] of [
    [bob, 'ADMIN'],
    [ann, 'MEMBER'],
    [ada, 'VIEWER'],
  ] as const) {
    const change = ada.send('PATCH', `/workspaces/${harbor.id}/members/${person.id}`, { role });
    await expect(change).rejects.toThrow(/answered (403|409)/);
  }
});

test('members see no addresses and nothing to manage, also with a typed address', async ({
  page,
}) => {
  const { ann, bob, harbor } = await createTeam();
  await invite(ann, harbor, { email: 'secret@example.test' });
  const answers: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/members')) {
      void response.text().then(
        (text) => answers.push(text),
        () => {},
      );
    }
  });
  await page.goto(`${pathOf(harbor)}?view=invitations&member=${ann.id}`);
  await enterCredentials(page, bob);
  await expect(page.getByRole('dialog', { name: fullName(ann) })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(table(page).getByRole('row')).toHaveCount(5);
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(button(page, 'Invite')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Actions for (?!you)/ })).toHaveCount(0);
  expect(await page.content()).not.toContain(ann.email);
  expect(answers.join()).not.toContain(ann.email);
});

test('a removed member loses the open page', async ({ page, openBrowser }) => {
  const { ann, bob, harbor } = await createTeam();
  const other = await (await openBrowser()).newPage();
  await signInTo(other, bob, pathOf(harbor));
  await expect(table(other)).toBeVisible();
  await signInTo(page, ann, pathOf(harbor));
  await chooseFor(page, fullName(bob), 'Remove from workspace');
  const dialog = page.getByRole('alertdialog', { name: `Remove ${fullName(bob)} from Harbor?` });
  await expect(dialog).toBeVisible();
  await button(page, 'Remove member').click();
  await expect(page.getByText(`${fullName(bob)} was removed`)).toBeVisible();
  await expect(table(page).getByRole('row')).toHaveCount(4);
  expect((await readRoles(ann, harbor))[bob.email]).toBeUndefined();

  // Removed, but still signed in.
  await comeBack(other);
  await expectTitle(other, MISSING);
  await expect(other.getByText(/Harbor|Ann /)).toHaveCount(0);
  await other.goto('/app');
  await expectTitle(other, 'Welcome, Bob');
});

test('an admin who is demoted cannot finish what is open, and loses the addresses', async ({
  page,
}) => {
  const { ann, ada, bob, harbor } = await createTeam();
  await signInTo(page, ada, pathOf(harbor));
  await chooseFor(page, fullName(bob), 'Remove from workspace');
  await ann.send('PATCH', `/workspaces/${harbor.id}/members/${ada.id}`, { role: 'MEMBER' });
  await button(page, 'Remove member').click();
  await expect(page.getByRole('alert').filter({ hasText: /does not allow this/ })).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(button(page, `Actions for ${fullName(bob)}`)).toHaveCount(0);
  await expect(page.getByText(bob.email)).toHaveCount(0);
  expect((await readRoles(ann, harbor))[bob.email]).toBe('MEMBER');
});

test('a member leaves one workspace, then the last one', async ({ page, context }) => {
  const { ann, bob, harbor } = await createTeam();
  const lagoon = await createWorkspace(ann, 'Lagoon');
  await addMember(ann, lagoon, bob, 'VIEWER');
  await signInTo(page, bob, pathOf(harbor));
  const tab = await context.newPage();
  await tab.goto(pathOf(harbor));
  await expect(table(tab)).toBeVisible();

  const leave = async (name: string) => {
    await button(page, 'Leave workspace').click();
    const dialog = page.getByRole('alertdialog', { name: `Leave ${name}?` });
    await dialog.getByRole('button', { name: 'Leave workspace' }).click();
  };
  await leave('Harbor');
  await expectTitle(page, 'Lagoon');
  await expect(page.getByText('You left Harbor')).toBeVisible();
  expect((await readRoles(ann, harbor))[bob.email]).toBeUndefined();
  // Neither the history nor another tab brings it back.
  await page.goto(pathOf(harbor));
  await expectTitle(page, MISSING);
  await comeBack(tab);
  await expectTitle(tab, MISSING);

  await page.goto(pathOf(lagoon));
  await leave('Lagoon');
  await expectTitle(page, 'Welcome, Bob');
});

test('the owner cannot leave', async ({ page }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, pathOf(harbor));
  await button(page, 'Leave workspace').click();
  const dialog = page.getByRole('alertdialog', { name: 'You own Harbor' });
  await expect(dialog.getByRole('button')).toHaveText('Close');
  await expect(ann.send('POST', `/workspaces/${harbor.id}/leave`)).rejects.toThrow('409');
});

test('a workspace that is deleted closes the page', async ({ page }) => {
  const { ann, bob, harbor } = await createTeam();
  await signInTo(page, bob, pathOf(harbor));
  await expect(table(page)).toBeVisible();
  await deleteWorkspace(ann, harbor);
  await comeBack(page);
  await expectTitle(page, MISSING);
  await expect(page.getByText(/Harbor|Ann /)).toHaveCount(0);
});

test('each workspace has its own role and its own members', async ({ page }) => {
  const { ann, bob, harbor } = await createTeam();
  const own = await createWorkspace(bob, 'Own');
  await addMember(bob, own, ann, 'VIEWER');
  await signInTo(page, bob, pathOf(own));
  await expect(button(page, 'Invite')).toBeVisible();
  await expect(rowOf(page, ann)).toContainText(ann.email);
  await switchTo(page, 'Harbor');
  await expectTitle(page, 'Harbor');
  await link(page, 'Members').click();
  await expect(page).toHaveURL(pathOf(harbor));
  await expect(table(page).getByRole('row')).toHaveCount(5);
  await expect(button(page, 'Invite')).toHaveCount(0);
  await expect(page.getByText(ann.email)).toHaveCount(0);
});

/** Nothing can be scrolled sideways, neither the page nor an open dialog. */
async function expectToFit(page: Page): Promise<void> {
  const excess = await page.evaluate(() =>
    [...document.querySelectorAll('html, main, [role=dialog], [role=alertdialog]')].map(
      (element) => element.scrollWidth - element.clientWidth,
    ),
  );
  expect(excess).toEqual(excess.map(() => 0));
}

for (const width of [320, 390, 768, 1280]) {
  test(`nothing sticks out at ${width} pixels, and dialogs fit`, async ({ page }) => {
    const { ann, bob, harbor } = await createTeam();
    await invite(ann, harbor, {
      email: `${'long-address-'.repeat(4)}${bob.id.slice(0, 8)}@example.test`,
    });
    await page.setViewportSize({ width, height: 700 });
    await signInTo(page, ann, pathOf(harbor));
    await expect(button(page, fullName(bob))).toBeVisible();
    await expectToFit(page);
    await button(page, fullName(bob)).click();
    const box = await page.getByRole('dialog').boundingBox();
    // WebKit reports fractions of a pixel.
    expect(Math.round(box?.width ?? Infinity)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button(page, 'Invite').click();
    await expect(button(page, 'Send invitation')).toBeInViewport();
    await button(page, 'Cancel').click();
    await page.getByRole('tab', { name: 'Invitations' }).click();
    await expect(page.getByRole('list', { name: 'Invitations' })).toBeVisible();
    await expectToFit(page);
  });
}

test('names stay readable next to an open sidebar on a small laptop', async ({ page }) => {
  const { ann, bob, harbor } = await createTeam();
  await page.setViewportSize({ width: 1024, height: 768 });
  await signInTo(page, ann, pathOf(harbor));
  await button(page, 'Expand the sidebar').click();
  await expect(button(page, 'Collapse the sidebar')).toBeVisible();
  const name = button(page, fullName(bob));
  await expect(name).toBeVisible();
  expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});

test('text of twice the size fits on a phone, also in dialogs', async ({ page }) => {
  const { ann, bob, harbor } = await createTeam();
  await page.setViewportSize({ width: 390, height: 800 });
  await signInTo(page, ann, pathOf(harbor));
  // As a larger font size in the settings of the browser.
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(button(page, fullName(bob))).toBeVisible();
  await expectToFit(page);
  await button(page, fullName(bob)).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectToFit(page);
  await button(page, 'Change role').click();
  await expect(page.getByRole('radio', { name: 'Viewer' })).toBeVisible();
  await expectToFit(page);
  await button(page, 'Cancel').click();
  await button(page, 'Remove from workspace').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expectToFit(page);
});
