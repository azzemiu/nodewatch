import type { Page } from '@playwright/test';
import type { Account } from './accounts.js';
import { expect } from './test.js';

export const START_TITLE = 'Know it’s down. Know who’s on it.';
export const SIGN_IN_TITLE = 'Sign in to Nodewatch';

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
/** Exactly, because "Password" is also a part of other names. */
export const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

/** Every page has one main heading, which tells them apart. */
export const expectTitle = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

/** The page for people without a workspace, where new accounts arrive. */
export const expectSignedIn = (page: Page, { firstName }: Account) =>
  expectTitle(page, `Welcome, ${firstName}`);

/** Fills in the form that is open. */
export async function enterCredentials(
  page: Page,
  { email, password }: Pick<Account, 'email' | 'password'>,
): Promise<void> {
  await expectTitle(page, SIGN_IN_TITLE);
  await field(page, 'Email address').fill(email);
  await field(page, 'Password').fill(password);
  await button(page, 'Sign in').click();
}

export async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto('/login');
  await enterCredentials(page, account);
  await expectSignedIn(page, account);
}

export const switcher = (page: Page) =>
  page.getByRole('button', { name: /, (switch workspace|workspaces)$/ });

/** Signs in somebody who has a workspace. */
export async function signInTo(page: Page, account: Account, path = '/app'): Promise<void> {
  await page.goto(path);
  await enterCredentials(page, account);
  await expect(switcher(page)).toBeVisible();
}

/** With the menu of the account, which is there on all pages except on phones. */
export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: /, account$/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

/**
 * As when somebody comes back to the tab. A page that was painted a moment ago does not listen yet,
 * and nobody is that fast, so it finishes first.
 */
export const comeBack = (page: Page) =>
  page.evaluate(async () => {
    for (let frame = 0; frame < 2; frame++) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve));
      });
    }
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });

/** Opens the menu in the row of a member. */
export async function chooseFor(page: Page, name: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

export async function switchTo(page: Page, name: string): Promise<void> {
  await switcher(page).click();
  const panel = page.getByRole('dialog', { name: 'Workspaces' });
  await panel.getByRole('link', { name: new RegExp(`^${name}\\b`) }).click();
}

export async function fillInRegistration(
  page: Page,
  { firstName, lastName, email, password }: Account,
  confirmation = password,
): Promise<void> {
  await field(page, 'First name').fill(firstName);
  await field(page, 'Last name').fill(lastName);
  await field(page, 'Email address').fill(email);
  await field(page, 'Password').fill(password);
  await field(page, 'Confirm password').fill(confirmation);
}

export async function chooseNewPassword(page: Page, password: string): Promise<void> {
  await field(page, 'New password').fill(password);
  await field(page, 'Confirm new password').fill(password);
  await button(page, 'Reset password').click();
}

/** Fills in the open dialog of a transfer, deletion or restoration, and sends it. */
export async function confirmWithPassword(
  page: Page,
  action: string,
  { name, password }: { name?: string; password: string },
): Promise<void> {
  const dialog = page.getByRole('alertdialog');
  if (name !== undefined) await dialog.getByLabel('Name of the workspace').fill(name);
  await dialog.getByLabel('Your password', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: action, exact: true }).click();
}
