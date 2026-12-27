import { button, expectTitle, link, SIGN_IN_TITLE, START_TITLE } from '../support/steps.js';
import { expect, test } from '../support/test.js';

test('the start page leads to signing in, registering and the system status', async ({
  page,
  authRequests,
}) => {
  await page.goto('/');
  await expectTitle(page, START_TITLE);
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('contentinfo').getByRole('link', { name: 'System status' }).click();
  await expectTitle(page, 'System Status');
  await expect(page.getByText('System operational')).toBeVisible();
  // Public pages work without knowing who is there.
  expect(authRequests).toEqual([]);

  await page.goBack();
  await header.getByRole('link', { name: 'Get started', exact: true }).click();
  await expectTitle(page, 'Create your account');
  await page.goBack();
  await header.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expectTitle(page, SIGN_IN_TITLE);
});

const PAGES = {
  '/': START_TITLE,
  '/status': 'System Status',
  '/login': SIGN_IN_TITLE,
  '/register': 'Create your account',
  '/forgot-password': 'Forgot your password?',
  '/verify-email': 'Open the link in your email',
  '/reset-password': 'Open the link in your email',
  '/no/such/page': 'Page not found',
  // They exist only in development.
  '/dev/ui': 'Page not found',
  '/dev/auth': 'Page not found',
};

test('every address can be opened directly', async ({ page }) => {
  for (const [path, title] of Object.entries(PAGES)) {
    await page.goto(path);
    await expectTitle(page, title);
    await expect(page).toHaveURL(path);
  }
});

test('the pages around an account lead to each other', async ({ page }) => {
  await page.goto('/login');
  await link(page, 'Create an account').click();
  await expectTitle(page, 'Create your account');
  await link(page, 'Sign in').click();
  await expectTitle(page, SIGN_IN_TITLE);
  await link(page, 'Forgot password?').click();
  await expectTitle(page, 'Forgot your password?');
  await expect(button(page, 'Send reset link')).toBeVisible();
  await link(page, 'Back to sign in').click();
  await expectTitle(page, SIGN_IN_TITLE);
});
