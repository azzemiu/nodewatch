import { createAccount, inventPerson } from '../support/accounts.js';
import { inventPassword } from '../support/secrets.js';
import {
  button,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  field,
  link,
  SIGN_IN_TITLE,
  signIn,
  START_TITLE,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

test('a session lasts until signing out, and leaves nothing behind', async ({ page, context }) => {
  const ann = await createAccount('Ann');
  await signIn(page, ann);
  await expect(page.getByText(ann.email)).toBeVisible();
  await page.reload();
  await expectSignedIn(page, ann);

  // The refresh token is out of reach for scripts, and nothing else is stored.
  const cookies = await context.cookies();
  expect(cookies.map(({ httpOnly, sameSite }) => ({ httpOnly, sameSite }))).toEqual([
    { httpOnly: true, sameSite: 'Lax' },
  ]);
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, history.state]),
  );
  expect(stored).not.toMatch(/eyJ|@example/);

  await button(page, 'Sign out').click();
  await expectTitle(page, SIGN_IN_TITLE);
  await expect(page.getByText('You have signed out.')).toBeVisible();
  expect((await context.cookies()).map(({ value }) => value).join('')).toBe('');

  await page.goto('/app');
  await expectTitle(page, SIGN_IN_TITLE);
  await page.goBack();
  await expect(page.getByText(ann.email)).toHaveCount(0);
});

test('wrong credentials get the same answer for known and unknown addresses', async ({ page }) => {
  const ann = await createAccount('Ann');
  const rejection = page.getByText('The email address or password is incorrect.');
  await page.goto('/login');
  await enterCredentials(page, inventPerson('Nobody'));
  await expect(rejection).toBeVisible();
  await enterCredentials(page, { email: ann.email, password: inventPassword() });
  await expect(rejection).toBeVisible();
  await expect(field(page, 'Password')).toBeFocused();
  await enterCredentials(page, ann);
  await expectSignedIn(page, ann);
});

test('a protected page asks for signing in and then opens', async ({ page }) => {
  const ann = await createAccount('Ann');
  await page.goto('/app');
  await expectTitle(page, SIGN_IN_TITLE);
  await expect(page).toHaveURL('/login?returnTo=%2Fapp');
  await enterCredentials(page, ann);
  await expectSignedIn(page, ann);
  await expect(page).toHaveURL('/app');
});

test('signed-in users skip the forms, and never leave the application', async ({ page }) => {
  const ann = await createAccount('Ann');
  await signIn(page, ann);
  for (const path of [
    '/login',
    '/register',
    '/login?returnTo=%2F%2Fexample.org',
    '/login?returnTo=https%3A%2F%2Fexample.org',
    '/login?returnTo=javascript%3Aalert(1)',
  ]) {
    await page.goto(path);
    await expectSignedIn(page, ann);
    await expect(page).toHaveURL('/app');
  }
  await page.goto('/login?returnTo=%2Fstatus');
  await expect(page).toHaveURL('/status');
});

test('the start page asks for no session, and one click leads to the application', async ({
  page,
  authRequests,
}) => {
  const ann = await createAccount('Ann');
  await signIn(page, ann);
  authRequests.length = 0;
  await page.goto('/');
  await expectTitle(page, START_TITLE);
  await page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true }).click();
  // Would contain the login if somebody had to sign in again.
  await expectSignedIn(page, ann);
  expect(authRequests).toEqual(['/auth/refresh', '/auth/me']);
  await page.goBack();
  await link(page, 'Open app').click();
  await expectSignedIn(page, ann);
});

test('an open page renews its access token in time', async ({ page, authRequests }) => {
  const ann = await createAccount('Ann');
  await page.clock.install();
  await signIn(page, ann);
  const countRenewals = () => authRequests.filter((path) => path === '/auth/refresh').length;
  const before = countRenewals();
  // Tokens are valid for 15 minutes.
  await page.clock.fastForward('14:30');
  await expect.poll(countRenewals).toBe(before + 1);
  await expectSignedIn(page, ann);
});
