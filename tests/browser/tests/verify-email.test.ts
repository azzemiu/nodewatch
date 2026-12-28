import { createAccount, inventPerson } from '../support/accounts.js';
import { receiveLink, waitForCooldown } from '../support/mailbox.js';
import { button, expectTitle, fillInRegistration, link, signIn } from '../support/steps.js';
import { expect, test } from '../support/test.js';

const READY = 'Verify your email address';
const INVALID = 'This link doesn’t work';

test('a link verifies once and only after a click, and other tabs notice', async ({
  page,
  context,
  authRequests,
}) => {
  const ann = await createAccount('Ann');
  await signIn(page, ann);
  await page.goto('/app/account');
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible();

  const address = await receiveLink(ann.email, 'verify-email');
  const tab = await context.newPage();
  await tab.goto(address);
  await expectTitle(tab, READY);
  await expect(tab).toHaveURL('/verify-email');
  // Programs that check emails open links too.
  expect(authRequests).not.toContain('/auth/verify-email');

  await button(tab, 'Verify email address').click();
  await expectTitle(tab, 'Email verified');
  await expect(tab.getByText(`You are signed in as ${ann.email}.`)).toBeVisible();
  await tab.reload();
  await expectTitle(tab, 'Email verified');

  // What the browser does when somebody returns to the first window.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();

  await tab.goto(address);
  await button(tab, 'Verify email address').click();
  await expectTitle(tab, INVALID);
});

test('only the newest link works', async ({ page }) => {
  const sam = inventPerson('Sam');
  await page.clock.install();
  await page.goto('/register');
  await fillInRegistration(page, sam);
  await button(page, 'Create account').click();
  await expectTitle(page, 'Check your email');
  const first = await receiveLink(sam.email, 'verify-email');

  // The page asks for a pause of a minute, and the API of this test for a second.
  const resend = page.getByRole('button', { name: /^Resend/ });
  await expect(resend).toBeDisabled();
  await waitForCooldown(sam.email, 'verify-email');
  await page.clock.fastForward('01:01');
  await expect(resend).toBeEnabled();
  await resend.click();
  const second = await receiveLink(sam.email, 'verify-email', 2);

  await page.goto(first);
  await button(page, 'Verify email address').click();
  await expectTitle(page, INVALID);
  await page.goto(second);
  await button(page, 'Verify email address').click();
  await expectTitle(page, 'Email verified');
  await expect(link(page, 'Continue to sign in')).toBeVisible();
});
