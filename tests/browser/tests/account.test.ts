import { createPerson, createWorkspace } from '../support/api.js';
import { inventPassword } from '../support/secrets.js';
import {
  button,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  field,
  link,
  SIGN_IN_TITLE,
  signInTo,
  signOut,
  switcher,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const SECURITY = '/app/account/security';

test('changing the password ends all sessions, and only the new one works', async ({
  page,
  openBrowser,
}) => {
  const ann = await createPerson('Ann');
  const other = await (await openBrowser()).newPage();
  await signInTo(other, ann, SECURITY);
  await signInTo(page, ann, SECURITY);
  const password = inventPassword();
  await field(page, 'Current password').fill(ann.password);
  await field(page, 'New password').fill(password);
  await field(page, 'Confirm new password').fill(password);
  await button(page, 'Change password').click();
  await expectTitle(page, SIGN_IN_TITLE);
  await expect(
    page.getByText('Your password was changed. Sign in with the new one.'),
  ).toBeVisible();
  await other.reload();
  await expectTitle(other, SIGN_IN_TITLE);
  await enterCredentials(other, ann);
  await expect(other.getByRole('alert').filter({ hasText: /password/i })).toBeVisible();
  await enterCredentials(page, { ...ann, password });
  await expectSignedIn(page, ann);
});

test('a wrong current password changes nothing', async ({ page }) => {
  const ann = await createPerson('Ann');
  await signInTo(page, ann, SECURITY);
  const password = inventPassword();
  await field(page, 'Current password').fill(password);
  await field(page, 'New password').fill(password + password);
  await field(page, 'Confirm new password').fill(password + password);
  await button(page, 'Change password').click();
  await expect(field(page, 'Current password')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'Current password')).toBeFocused();
  await expect(page).toHaveURL(SECURITY);
});

test('another session can be ended, and then all of them', async ({ page, openBrowser }) => {
  const ann = await createPerson('Ann');
  const other = await (await openBrowser()).newPage();
  await signInTo(page, ann, SECURITY);
  // Besides the one of the test itself.
  const others = page.getByRole('button', { name: /^Sign out .+ signed in/ });
  await expect(others).toHaveCount(1);
  await signInTo(other, ann, SECURITY);
  await page.reload();
  await expect(others).toHaveCount(2);
  await others.first().click();
  await expect(others).toHaveCount(1);
  await others.first().click();
  await expect(others).toHaveCount(0);
  await other.reload();
  await expectTitle(other, SIGN_IN_TITLE);
  await button(page, 'Sign out everywhere').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out everywhere' }).click();
  await expectTitle(page, SIGN_IN_TITLE);
});

test('the appearance is the same everywhere, and survives a reload', async ({ page, context }) => {
  const ann = await createPerson('Ann');
  await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, '/app/account/appearance');
  const tab = await context.newPage();
  await tab.goto('/app/account/appearance');
  await expect(tab.getByRole('radio', { name: 'Compact' })).toBeVisible();
  for (const name of ['Dark', 'Compact', 'Icons only']) {
    await page.getByRole('main').getByText(name, { exact: true }).click();
    await expect(tab.getByRole('radio', { name })).toBeChecked();
  }
  await expect(button(tab, 'Expand the sidebar')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Compact' })).toBeChecked();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await button(page, 'Expand the sidebar').click();
  await expect(tab.getByRole('radio', { name: 'Labels' })).toBeChecked();
});

test('the next account finds nothing of the one before', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, '/app/account');
  await expect(page.getByRole('main').getByText(ann.email)).toBeVisible();
  await signOut(page);
  await expectTitle(page, SIGN_IN_TITLE);
  await enterCredentials(page, bob);
  await expect(switcher(page)).toContainText('No workspace yet');
  await page.goto('/app/account');
  await expect(page.getByRole('main').getByText(bob.email)).toBeVisible();
  await expect(page.getByText(/Harbor|Ann /)).toHaveCount(0);
  await link(page, 'Deleted workspaces').click();
  await expect(page.getByText('Nothing to restore')).toBeVisible();
});
