import { createAccount } from '../support/accounts.js';
import {
  button,
  enterCredentials,
  expectSignedIn,
  expectTitle,
  SIGN_IN_TITLE,
  signIn,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

test('tabs share one session, sign out together and follow another account', async ({
  page,
  context,
}) => {
  const [ann, bob] = [await createAccount('Ann'), await createAccount('Bob')];
  await signIn(page, ann);
  const tabs = [page, await context.newPage(), await context.newPage()];
  await Promise.all(tabs.map((tab) => tab.goto('/app')));
  await Promise.all(tabs.map((tab) => expectSignedIn(tab, ann)));

  // Each refresh token works once. Two tabs that use the same one would end the session.
  for (let round = 0; round < 3; round++) {
    await Promise.all(tabs.map((tab) => tab.reload()));
    await Promise.all(tabs.map((tab) => expectSignedIn(tab, ann)));
  }

  await button(page, 'Sign out').click();
  for (const tab of tabs) {
    await expectTitle(tab, SIGN_IN_TITLE);
    await expect(tab.getByText(ann.email)).toHaveCount(0);
  }

  await enterCredentials(page, bob);
  for (const tab of tabs) {
    await expectSignedIn(tab, bob);
    await expect(tab.getByText(bob.email)).toBeVisible();
    await expect(tab.getByText(ann.email)).toHaveCount(0);
  }
});

test('a session that ended elsewhere shows nothing private when the tab opens again', async ({
  page,
  context,
  openBrowser,
}) => {
  const ann = await createAccount('Ann');
  await signIn(page, ann);
  const other = await context.newPage();
  await other.goto('/app');
  await expectSignedIn(other, ann);

  // Another browser takes over the cookie and signs out, so no message reaches the tabs.
  const thief = await openBrowser();
  await thief.addCookies(await context.cookies());
  const elsewhere = await thief.newPage();
  await elsewhere.goto('/app');
  await expectSignedIn(elsewhere, ann);
  await button(elsewhere, 'Sign out').click();
  await expectTitle(elsewhere, SIGN_IN_TITLE);

  await page.reload();
  await expectTitle(page, SIGN_IN_TITLE);
  await expectTitle(other, SIGN_IN_TITLE);
  await expect(other.getByText(ann.email)).toHaveCount(0);
});
