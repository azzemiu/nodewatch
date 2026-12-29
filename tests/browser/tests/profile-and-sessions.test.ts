import type { Page } from '@playwright/test';
import { addMember, createPerson, createWorkspace, invite } from '../support/api.js';
import { readAccount } from '../support/database.js';
import {
  button,
  comeBack,
  enterCredentials,
  expectTitle,
  field,
  link,
  SIGN_IN_TITLE,
  signInTo,
  signOut,
  switchTo,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const ACCOUNT = '/app/account';
const SECURITY = '/app/account/security';
const main = (page: Page) => page.getByRole('main');
const accountMenu = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}\\s?, account$`) });
const others = (page: Page) => page.getByRole('button', { name: /^Sign out .+ signed in/ });
const dialog = (page: Page) => page.getByRole('alertdialog');

async function enterName(page: Page, first: string, last: string): Promise<void> {
  await button(page, 'Edit your name').click();
  await field(page, 'First name').fill(first);
  await field(page, 'Last name').fill(last);
}

async function signOutOthers(page: Page): Promise<void> {
  await button(page, 'Sign out all other sessions').click();
  await expect(dialog(page)).toContainText('You stay signed in here.');
  await button(page, 'Sign out other sessions').click();
}

test('a new name reaches every page, every workspace and the other members', async ({
  page,
  openBrowser,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  const lagoon = await createWorkspace(ann, 'Lagoon');
  await addMember(ann, harbor, bob, 'ADMIN');
  await invite(ann, harbor, { email: `someone-${ann.id}@example.test` });
  const other = await (await openBrowser()).newPage();
  await other.clock.install();
  await signInTo(other, bob, `/w/${harbor.id}/members`);
  await expect(main(other)).toContainText('Ann Example');

  await signInTo(page, ann, `/w/${harbor.id}/members`);
  await expect(main(page)).toContainText('Ann Example');
  await accountMenu(page, 'Ann Example').click();
  await page.getByRole('menuitem', { name: 'Your account' }).click();
  await enterName(page, '  Әлия ', "O'Neil");
  await button(page, 'Save changes').click();
  const name = "Әлия O'Neil";
  await expect(accountMenu(page, name)).toBeVisible();
  await expect(main(page).getByText(name)).toBeVisible();
  await expect(button(page, 'Edit your name')).toBeFocused();
  const { activeSessions, ...stored } = await readAccount(ann.id);
  expect(stored).toEqual({ name, email: ann.email, isVerified: true });
  expect(activeSessions).toBe(2);

  await link(page, 'Members').click();
  await expect(main(page)).toContainText(name);
  await expect(page.getByText('Ann Example')).toHaveCount(0);
  await link(page, 'Settings').click();
  await expect(main(page)).toContainText(`${name} (you)`);
  await switchTo(page, 'Lagoon');
  await page.goto(`/w/${lagoon.id}/members`);
  await expect(main(page)).toContainText(name);
  await expect(accountMenu(page, name)).toBeVisible();

  // A list that is a few seconds old is not loaded again.
  await other.clock.fastForward('00:10');
  await comeBack(other);
  await expect(main(other)).toContainText(name);
  await expect(main(other)).not.toContainText('Ann Example');
  await link(other, 'Settings').click();
  await expect(main(other)).toContainText(name);

  await signOut(page);
  await enterCredentials(page, ann);
  await expect(accountMenu(page, name)).toBeVisible();
});

test('invalid and cancelled names change nothing', async ({ page }) => {
  const ann = await createPerson('Ann');
  await signInTo(page, ann, ACCOUNT);
  await enterName(page, '   ', 'x'.repeat(101));
  await field(page, 'Last name').press('Enter');
  await expect(page.getByText('Enter your first name.')).toBeVisible();
  await expect(page.getByText('Use up to 100 characters.')).toBeVisible();
  await expect(field(page, 'First name')).toBeFocused();
  await link(page, 'Security').click();
  await expect(dialog(page)).toContainText('Your change is not saved yet.');
  await button(page, 'Keep editing').click();
  await button(page, 'Cancel').click();
  await expect(accountMenu(page, 'Ann Example')).toBeVisible();
  await button(page, 'Edit your name').click();
  await expect(field(page, 'First name')).toHaveValue('Ann');
  expect((await readAccount(ann.id)).name).toBe('Ann Example');
});

test('tabs share a new name at once, and an account switch leaves nothing of it', async ({
  page,
  context,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  await signInTo(page, ann, ACCOUNT);
  const tab = await context.newPage();
  await tab.goto(ACCOUNT);
  await expect(accountMenu(tab, 'Ann Example')).toBeVisible();
  await enterName(page, 'Zoe', 'Winter');
  await field(page, 'Last name').press('Enter');
  await expect(accountMenu(tab, 'Zoe Winter')).toBeVisible();
  await signOut(page);
  await expectTitle(tab, SIGN_IN_TITLE);
  await enterCredentials(page, bob);
  await expect(accountMenu(page, 'Bob Example')).toBeVisible();
  await tab.goto(ACCOUNT);
  await expect(accountMenu(tab, 'Bob Example')).toBeVisible();
  await expect(tab.getByText('Zoe')).toHaveCount(0);
});

test('a saved name whose answer gets lost is found', async ({ page }) => {
  const ann = await createPerson('Ann');
  await signInTo(page, ann, ACCOUNT);
  await enterName(page, 'Zoe', 'Winter');
  let sent = 0;
  await page.route('**/auth/me', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    sent++;
    await route.fetch();
    await route.abort();
  });
  await button(page, 'Save changes').click();
  await expect(accountMenu(page, 'Zoe Winter')).toBeVisible();
  expect(sent).toBe(1);
  expect((await readAccount(ann.id)).name).toBe('Zoe Winter');
});

test('all other sessions end, and this one stays in all of its tabs', async ({
  page,
  context,
  openBrowser,
}) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const second = await (await openBrowser()).newPage();
  const third = await (await openBrowser()).newPage();
  await signInTo(second, ann, ACCOUNT);
  await signInTo(third, ann, SECURITY);
  await signInTo(page, ann, SECURITY);
  const tab = await context.newPage();
  await tab.goto(SECURITY);
  // Two browsers, and the session of the test itself.
  await expect(others(page)).toHaveCount(3);
  await expect(others(tab)).toHaveCount(3);
  await expect(page.getByText('You have 3 other sessions.')).toBeVisible();

  await signOutOthers(page);
  await expect(page.getByText('3 other sessions were signed out')).toBeVisible();
  await expect(page.getByText('You are only signed in here.')).toBeVisible();
  await expect(button(page, 'Sign out all other sessions')).toHaveCount(0);
  await expect(page).toHaveURL(SECURITY);
  await expect(others(tab)).toHaveCount(0);
  expect((await readAccount(ann.id)).activeSessions).toBe(1);
  expect((await readAccount(bob.id)).activeSessions).toBe(1);
  await bob.send('GET', '/auth/me');

  // One asks the API with its old token, the other one tries to renew the session.
  await comeBack(second);
  await expectTitle(second, SIGN_IN_TITLE);
  await third.reload();
  await expectTitle(third, SIGN_IN_TITLE);
  for (const own of [page, tab]) {
    await own.reload();
    await expect(own.getByText('You are only signed in here.')).toBeVisible();
  }
});

test('whoever was signed out can sign in again', async ({ page, openBrowser }) => {
  const ann = await createPerson('Ann');
  const other = await (await openBrowser()).newPage();
  await signInTo(other, ann, SECURITY);
  await signOutOthers(other);
  await expect(other.getByText('1 other session was signed out')).toBeVisible();
  await signInTo(page, ann, SECURITY);
  await expect(others(page)).toHaveCount(1);
  await signOutOthers(page);
  await expect(page.getByText('1 other session was signed out')).toBeVisible();
  await comeBack(other);
  await enterCredentials(other, ann);
  await expect(accountMenu(other, 'Ann Example')).toBeVisible();
  await page.reload();
  await expect(others(page)).toHaveCount(1);
});

test('signing out others is checked after a lost answer, and never sent twice', async ({
  page,
}) => {
  const ann = await createPerson('Ann');
  await signInTo(page, ann, SECURITY);
  await expect(others(page)).toHaveCount(1);
  let sent = 0;
  await page.route('**/auth/logout-others', async (route) => {
    sent++;
    await route.fetch();
    await route.abort();
  });
  // The first look for the result fails as well.
  await page.route('**/auth/sessions', (route) => route.abort(), { times: 1 });
  await signOutOthers(page);
  await expect(button(page, 'Check the result')).toBeVisible();
  await button(page, 'Check the result').click();
  await expect(page.getByText('All other sessions were signed out')).toBeVisible();
  await expect(page.getByText('You are only signed in here.')).toBeVisible();
  expect(sent).toBe(1);
  expect((await readAccount(ann.id)).activeSessions).toBe(1);
});

for (const width of [320, 768, 1280]) {
  test(`profile and sessions fit and work with the keyboard at ${width} pixels`, async ({
    page,
  }) => {
    const ann = await createPerson('Ann');
    await page.setViewportSize({ width, height: 568 });
    await signInTo(page, ann, ACCOUNT);
    const expectToFit = async () => {
      const excess = await page.evaluate(() =>
        [...document.querySelectorAll('html, main, [role=alertdialog]')].map(
          (element) => element.scrollWidth - element.clientWidth,
        ),
      );
      expect(excess).toEqual(excess.map(() => 0));
    };
    await button(page, 'Edit your name').press('Enter');
    await expect(field(page, 'First name')).toBeFocused();
    await expectToFit();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Edit your name')).toBeFocused();
    await link(page, 'Security').click();
    await expect(others(page)).toHaveCount(1);
    await expectToFit();
    await button(page, 'Sign out all other sessions').press('Enter');
    await expect(dialog(page)).toBeVisible();
    await expectToFit();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, 'Sign out all other sessions')).toBeFocused();
  });
}
