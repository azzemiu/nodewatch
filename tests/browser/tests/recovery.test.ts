import { createAccount, inventPerson } from '../support/accounts.js';
import { countEmails, receiveLink } from '../support/mailbox.js';
import { inventPassword } from '../support/secrets.js';
import {
  button,
  chooseNewPassword,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  field,
  link,
  signIn,
  SIGN_IN_TITLE,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const READY = 'Reset your password';
const INVALID = 'This link doesn’t work';

test('a new password replaces the old one and ends all sessions', async ({ page, openBrowser }) => {
  const ann = await createAccount('Ann');
  const elsewhere = await (await openBrowser()).newPage();
  await signIn(elsewhere, ann);

  await page.goto('/login');
  await link(page, 'Forgot password?').click();
  await expectTitle(page, 'Forgot your password?');
  await field(page, 'Email address').fill(ann.email);
  await button(page, 'Send reset link').click();
  await expectTitle(page, 'Check your email');
  const address = await receiveLink(ann.email, 'reset-password');

  await page.goto(address);
  await expectTitle(page, READY);
  await expect(page).toHaveURL('/reset-password');
  const password = inventPassword();
  await chooseNewPassword(page, password);
  await expectTitle(page, 'Password updated');

  await elsewhere.reload();
  await expectTitle(elsewhere, SIGN_IN_TITLE);
  await expect(elsewhere.getByText(ann.email)).toHaveCount(0);

  await link(page, 'Continue to sign in').click();
  await enterCredentials(page, ann);
  await expect(page.getByText('The email address or password is incorrect.')).toBeVisible();
  await enterCredentials(page, { ...ann, password });
  await expectSignedIn(page, ann);

  await page.goto(address);
  await chooseNewPassword(page, inventPassword());
  await expectTitle(page, INVALID);
  await page.goto('/app');
  await expectSignedIn(page, ann);
});

test('an unknown address gets the same answer and no email', async ({ page }) => {
  const ann = await createAccount('Ann');
  const nobody = inventPerson('Nobody');
  const answers: string[] = [];
  for (const { email } of [nobody, ann]) {
    await page.goto('/forgot-password');
    await field(page, 'Email address').fill(email);
    await button(page, 'Send reset link').click();
    await expectTitle(page, 'Check your email');
    const answer = await page.getByRole('main').innerText();
    // The seconds until another email run on while the test reads them.
    expect(answer).toMatch(/in (60|5\d) s/);
    answers.push(answer.replace(email, 'ADDRESS').replace(/in \d+ s/, 'in N s'));
  }
  expect(answers[1]).toBe(answers[0]);
  // The first one would have arrived by now.
  await receiveLink(ann.email, 'reset-password');
  expect(await countEmails(nobody.email, 'reset-password')).toBe(0);
});

test('an invented link changes nothing and leads to a new one', async ({ page }) => {
  await page.goto('/reset-password?token=invented-token');
  await expectTitle(page, READY);
  await expect(page).toHaveURL('/reset-password');
  await chooseNewPassword(page, inventPassword());
  await expectTitle(page, INVALID);
  await link(page, 'Request a new link').click();
  await expectTitle(page, 'Forgot your password?');
});
