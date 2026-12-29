import type { Page } from '@playwright/test';
import {
  addMember,
  createPerson,
  createWorkspace,
  invite,
  readWorkspace,
  type Workspace,
} from '../support/api.js';
import {
  button,
  comeBack,
  expectTitle,
  field,
  link,
  signInTo,
  switcher,
  switchTo,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const settings = ({ id }: Workspace) => `/w/${id}/settings`;
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name' });

async function createTeam() {
  const [ann, ada, bob] = [
    await createPerson('Ann'),
    await createPerson('Ada'),
    await createPerson('Bob'),
  ];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, ada, 'ADMIN');
  await addMember(ann, harbor, bob, 'MEMBER');
  return { ann, ada, bob, harbor };
}

test('the owner renames the workspace, and the name changes everywhere', async ({ page }) => {
  const { ann, harbor } = await createTeam();
  await createWorkspace(ann, 'Lagoon');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await link(page, 'Settings').click();
  await expectTitle(page, 'Settings');
  await expect(nameField(page)).toHaveValue('Harbor');
  await nameField(page).fill('Marina');
  await button(page, 'Save name').click();
  await expect(switcher(page)).toContainText('Marina');
  await expect(page.getByRole('main')).not.toContainText('Harbor');
  expect((await readWorkspace(ann, harbor)).name).toBe('Marina');
  await switcher(page).click();
  const panel = page.getByRole('dialog', { name: 'Workspaces' });
  await expect(panel.getByRole('link', { name: /^Marina/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await link(page, 'Overview').click();
  await expectTitle(page, 'Marina');
  await page.reload();
  await expectTitle(page, 'Marina');
});

test('an admin may rename, a member only reads', async ({ page, openBrowser }) => {
  const { ada, bob, harbor } = await createTeam();
  await signInTo(page, ada, settings(harbor));
  await nameField(page).fill('Marina');
  await nameField(page).press('Enter');
  await expect(switcher(page)).toContainText('Marina');

  const other = await (await openBrowser()).newPage();
  await signInTo(other, bob, settings(harbor));
  await expect(other.getByText('The owner and admins can change the name.')).toBeVisible();
  await expect(other.getByRole('textbox')).toHaveCount(0);
  await expect(other.getByText(/^Ann /)).toBeVisible();
  const rename = bob.send('PATCH', `/workspaces/${harbor.id}`, { name: 'Bay' });
  await expect(rename).rejects.toThrow('403');
});

test('an admin who loses the role while editing cannot save', async ({ page }) => {
  const { ann, ada, harbor } = await createTeam();
  await signInTo(page, ada, settings(harbor));
  await nameField(page).fill('Marina');
  await ann.send('PATCH', `/workspaces/${harbor.id}/members/${ada.id}`, { role: 'VIEWER' });
  await button(page, 'Save name').click();
  await expect(page.getByText(/you cannot rename the workspace any more/)).toBeVisible();
  await expect(nameField(page)).toHaveCount(0);
  expect((await readWorkspace(ann, harbor)).name).toBe('Harbor');
});

test('two tabs that rename do not overwrite each other in silence', async ({ page, context }) => {
  const { ann, harbor } = await createTeam();
  await signInTo(page, ann, settings(harbor));
  await nameField(page).fill('Marina');
  const tab = await context.newPage();
  await tab.goto(settings(harbor));
  await nameField(tab).fill('Bay');
  await button(tab, 'Save name').click();
  await expect(switcher(tab)).toContainText('Bay');
  await comeBack(page);
  await expect(page.getByText(/Somebody has renamed the workspace to Bay/)).toBeVisible();
  await expect(nameField(page)).toHaveValue('Marina');
  await button(page, 'Cancel').click();
  await expect(nameField(page)).toHaveValue('Bay');
});

test('a rename whose answer gets lost is recognized', async ({ page }) => {
  const { ann, harbor } = await createTeam();
  await signInTo(page, ann, settings(harbor));
  let sent = 0;
  await page.route(`**/workspaces/${harbor.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    sent++;
    await route.fetch();
    await route.abort();
  });
  await nameField(page).fill('Marina');
  await button(page, 'Save name').click();
  await expect(switcher(page)).toContainText('Marina');
  expect(sent).toBe(1);
});

test('unsaved text is kept until somebody decides', async ({ page }) => {
  const { ann, harbor } = await createTeam();
  await createWorkspace(ann, 'Lagoon');
  await signInTo(page, ann, settings(harbor));
  await nameField(page).fill('Marina');
  await switchTo(page, 'Lagoon');
  const question = page.getByRole('alertdialog', { name: 'Leave without saving the name?' });
  await expect(question).toBeVisible();
  await button(page, 'Keep editing').click();
  await expect(question).toHaveCount(0);
  await expect(nameField(page)).toHaveValue('Marina');
  await switchTo(page, 'Lagoon');
  await button(page, 'Discard the change').click();
  await expectTitle(page, 'Lagoon');
  expect((await readWorkspace(ann, harbor)).name).toBe('Harbor');
});

test('the sections have addresses, and the history leads through them', async ({ page }) => {
  const { bob, harbor } = await createTeam();
  await signInTo(page, bob, `${settings(harbor)}/roles`);
  const sections = page.getByRole('navigation', { name: 'Settings of the workspace' });
  await expect(sections.getByRole('link', { name: 'Roles and permissions' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const own = page.getByRole('columnheader', { name: /You ?Member/ });
  await expect(own).toBeVisible();
  const row = page.getByRole('row', { name: /^Rename the workspace/ });
  await expect(row.getByRole('cell')).toHaveText(['Yes', 'Yes', 'No', 'No']);
  await sections.getByRole('link', { name: 'Danger zone' }).click();
  await expect(button(page, 'Leave workspace')).toBeVisible();
  await expect(page.getByText(/up to the owner, Ann /)).toBeVisible();
  await page.goBack();
  await expect(own).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(button(page, 'Leave workspace')).toBeVisible();
  await expect(page).toHaveURL(`${settings(harbor)}/danger-zone`);
});

test('strangers see nothing of the settings', async ({ page }) => {
  const { harbor } = await createTeam();
  const eve = await createPerson('Eve');
  await createWorkspace(eve, 'Own');
  await signInTo(page, eve, `${settings(harbor)}/danger-zone`);
  await expectTitle(page, 'This workspace is not available');
  await expect(page.getByText(/Harbor|Ann /)).toHaveCount(0);
});

for (const width of [320, 768, 1280]) {
  test(`settings and dialogs fit at ${width} pixels`, async ({ page }) => {
    const { ann, ada, harbor } = await createTeam();
    await invite(ann, harbor, { email: `someone-${ada.id}@example.test` });
    await page.setViewportSize({ width, height: 568 });
    await signInTo(page, ann, settings(harbor));
    const expectToFit = async () => {
      const excess = await page.evaluate(() =>
        [...document.querySelectorAll('html, main, [role=alertdialog]')].map(
          (element) => element.scrollWidth - element.clientWidth,
        ),
      );
      expect(excess).toEqual(excess.map(() => 0));
    };
    await expect(nameField(page)).toBeVisible();
    await expectToFit();
    await link(page, 'Roles and permissions').click();
    await expect(page.getByRole('table')).toBeVisible();
    await expectToFit();
    await link(page, 'Danger zone').click();
    // With the keyboard, because Safari does not focus a button that is clicked.
    await button(page, 'Transfer ownership').press('Enter');
    await page.getByRole('radio', { name: /Ada/ }).click();
    await expectToFit();
    await button(page, 'Continue').click();
    await expectToFit();
    // Everything can be reached, although it is higher than the window.
    await field(page, 'Your password').scrollIntoViewIfNeeded();
    await button(page, 'Cancel').scrollIntoViewIfNeeded();
    await expect(button(page, 'Cancel')).toBeInViewport();
    await button(page, 'Cancel').click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(button(page, 'Transfer ownership')).toBeFocused();
  });
}
