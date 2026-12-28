import { createAccount, inventPerson } from '../support/accounts.js';
import { countEmails, receiveLink } from '../support/mailbox.js';
import { inventPassword } from '../support/secrets.js';
import {
  button,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  field,
  fillInRegistration,
  link,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

test('somebody registers, gets an email and signs in', async ({ page }) => {
  const sam = inventPerson('Sam');
  await page.goto('/register');
  await fillInRegistration(page, sam);
  await button(page, 'Create account').click();
  await expectTitle(page, 'Check your email');
  await receiveLink(sam.email, 'verify-email');

  // The result survives a reload, but the address is kept nowhere.
  await page.reload();
  await expectTitle(page, 'Check your email');
  await expect(page.getByText(sam.email)).toHaveCount(0);

  await link(page, 'Go to sign in').click();
  await enterCredentials(page, sam);
  await expectSignedIn(page, sam);
  await expect(
    page.getByRole('heading', { name: 'Verify your email address first' }),
  ).toBeVisible();
});

test('mistakes are explained at their fields and never sent', async ({ page, authRequests }) => {
  const sam = inventPerson('Sam');
  await page.goto('/register');
  await button(page, 'Create account').click();
  await expect(field(page, 'First name')).toHaveAccessibleDescription('Enter your first name.');
  await expect(field(page, 'First name')).toBeFocused();

  await fillInRegistration(page, { ...sam, email: 'sam@example', password: 'too short' });
  await button(page, 'Create account').click();
  await expect(field(page, 'Email address')).toHaveAccessibleDescription(
    'Use the form name@example.com.',
  );
  await expect(field(page, 'Password')).toHaveAccessibleDescription(/at least 15 characters/);

  await fillInRegistration(page, sam, inventPassword());
  await button(page, 'Create account').click();
  await expect(field(page, 'Confirm password')).toHaveAccessibleDescription(
    'The passwords do not match.',
  );
  expect(authRequests).not.toContain('/auth/register');
});

test('a known address gets the same answer, and its account stays as it is', async ({ page }) => {
  const ann = await createAccount('Ann');
  await receiveLink(ann.email, 'verify-email');

  const answers: string[] = [];
  const intruder = { ...inventPerson('Mallory'), email: ann.email };
  for (const person of [inventPerson('Sam'), intruder]) {
    await page.goto('/register');
    await fillInRegistration(page, person);
    await button(page, 'Create account').click();
    await expectTitle(page, 'Check your email');
    answers.push((await page.getByRole('main').innerText()).replace(person.email, 'ADDRESS'));
  }
  expect(answers[1]).toBe(answers[0]);

  await page.goto('/login');
  await enterCredentials(page, intruder);
  await expect(page.getByText('The email address or password is incorrect.')).toBeVisible();
  await enterCredentials(page, ann);
  await expectSignedIn(page, ann);
  expect(await countEmails(ann.email, 'verify-email')).toBe(1);
});
