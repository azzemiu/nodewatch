import type { Page } from '@playwright/test';
import { inventPerson } from '../support/accounts.js';
import {
  addMember,
  createPerson,
  createWorkspace,
  deleteWorkspace,
  removeMember,
} from '../support/api.js';
import { receiveLink } from '../support/mailbox.js';
import {
  button,
  enterCredentials,
  expectTitle,
  field,
  fillInRegistration,
  link,
  signIn,
  signInTo,
  signOut,
  switcher,
  switchTo,
} from '../support/steps.js';
import { expect, test } from '../support/test.js';

const MISSING = 'This workspace is not available';

/** As when somebody comes back to the tab. */
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

test('a new user registers, verifies the address and creates a workspace', async ({ page }) => {
  const sam = inventPerson('Sam');
  await page.goto('/register');
  await fillInRegistration(page, sam);
  await button(page, 'Create account').click();
  await expectTitle(page, 'Check your email');
  await page.goto(await receiveLink(sam.email, 'verify-email'));
  await button(page, 'Verify email address').click();
  await expectTitle(page, 'Email verified');
  await signIn(page, sam);

  await field(page, 'Workspace name').fill('  Harbor Logistics ');
  await page.keyboard.press('Enter');
  await expectTitle(page, 'Harbor Logistics');
  await expect(page).toHaveURL(/\/w\/[0-9a-f-]{36}$/);
  await expect(switcher(page)).toContainText('Owner');
  await expect(page.getByRole('main')).toBeFocused();
  await page.reload();
  await expectTitle(page, 'Harbor Logistics');
});

test('an unverified address cannot create a workspace until it is verified', async ({
  page,
  context,
}) => {
  const uma = inventPerson('Uma');
  await page.goto('/register');
  await fillInRegistration(page, uma);
  await button(page, 'Create account').click();
  await expectTitle(page, 'Check your email');
  await signIn(page, uma);
  await expect(
    page.getByRole('heading', { name: 'Verify your email address first' }),
  ).toBeVisible();
  await expect(field(page, 'Workspace name')).toHaveCount(0);

  const tab = await context.newPage();
  await tab.goto(await receiveLink(uma.email, 'verify-email'));
  await button(tab, 'Verify email address').click();
  await expectTitle(tab, 'Email verified');
  await comeBack(page);
  await field(page, 'Workspace name').fill('Harbor');
  await button(page, 'Create workspace').click();
  await expectTitle(page, 'Harbor');
});

test('switching follows the address, and the last workspace opens again', async ({ page }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  const atlas = await createWorkspace(ann, 'Atlas');
  await signInTo(page, ann);
  await expectTitle(page, 'Your workspaces');
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Harbor/ })
    .click();
  await expectTitle(page, 'Harbor');
  await switchTo(page, 'Atlas');
  await expectTitle(page, 'Atlas');
  await expect(page).toHaveURL(`/w/${atlas.id}`);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.reload();
  await expectTitle(page, 'Atlas');
  await page.goBack();
  await expectTitle(page, 'Harbor');
  await page.goForward();
  await expectTitle(page, 'Atlas');
  await page.goto('/app');
  await expectTitle(page, 'Atlas');
  await page.goto(`/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
});

test('a link to a workspace opens after signing in', async ({ page }) => {
  const ann = await createPerson('Ann');
  await createWorkspace(ann, 'Atlas');
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
  await expect(page).toHaveURL(`/w/${harbor.id}`);
});

test('foreign, unknown and malformed workspaces get the same answer', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  await createWorkspace(ann, 'Harbor');
  const secret = await createWorkspace(bob, 'Secret plans');
  await signInTo(page, ann);
  await expectTitle(page, 'Harbor');
  const answers = new Set<string>();
  for (const id of [secret.id, '00000000-0000-4000-8000-000000000000', 'nonsense']) {
    await page.goto(`/w/${id}`);
    await expectTitle(page, MISSING);
    answers.add(await page.getByRole('main').innerText());
  }
  expect(answers.size).toBe(1);
  await expect(page.getByText('Secret plans')).toHaveCount(0);
  // The way back works, and the last own workspace is still known.
  await page.goto('/app');
  await expectTitle(page, 'Harbor');
});

test('a removed member loses the open workspace, and everything of it', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await addMember(ann, harbor, bob, 'VIEWER');
  await signInTo(page, bob);
  await expectTitle(page, 'Harbor');
  await expect(switcher(page)).toContainText('Viewer');
  await expect(page.getByText('Create and change tasks')).toHaveCount(0);

  await ann.send('PATCH', `/workspaces/${harbor.id}/members/${bob.id}`, { role: 'MEMBER' });
  await comeBack(page);
  await expect(switcher(page)).toContainText('Member');
  await expect(page.getByText('Create and change tasks')).toBeVisible();

  await removeMember(ann, harbor, bob);
  await comeBack(page);
  await expectTitle(page, MISSING);
  await expect(page.getByText('Harbor')).toHaveCount(0);
  // Still signed in, and without a workspace now.
  await page.goto('/app');
  await expectTitle(page, 'Welcome, Bob');
});

test('a deleted workspace leads to the others', async ({ page }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await createWorkspace(ann, 'Atlas');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
  await deleteWorkspace(ann, harbor);
  await comeBack(page);
  await expectTitle(page, MISSING);
  await link(page, 'Your workspaces').click();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await page.goto('/app');
  await expectTitle(page, 'Atlas');
});

test('the next account sees nothing of the one before', async ({ page }) => {
  const [ann, bob] = [await createPerson('Ann'), await createPerson('Bob')];
  const harbor = await createWorkspace(ann, 'Harbor');
  await createWorkspace(bob, 'Lagoon');
  await signInTo(page, ann);
  await expectTitle(page, 'Harbor');
  await signOut(page);
  await expect(page).toHaveURL('/login');
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(harbor.id);
  expect(stored).not.toContain(ann.id);

  await enterCredentials(page, bob);
  await expectTitle(page, 'Lagoon');
  await expect(page.getByText(/Harbor|Ann /)).toHaveCount(0);
  await page.goto(`/w/${harbor.id}`);
  await expectTitle(page, MISSING);
});

test('an interruption is reported, keeps the session, and ends by itself', async ({
  page,
  context,
}) => {
  const ann = await createPerson('Ann');
  await createWorkspace(ann, 'Atlas');
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
  // Firefox still reaches this computer when it is offline, so the requests fail here as well.
  await context.route('**/api/v1/**', (route) => route.abort('internetdisconnected'));
  await context.setOffline(true);
  await comeBack(page);
  await expect(page.getByText('This page may be out of date.')).toBeVisible();
  await expectTitle(page, 'Harbor');
  await context.unroute('**/api/v1/**');
  await context.setOffline(false);
  await expect(page.getByText('This page may be out of date.')).toHaveCount(0);
  await switchTo(page, 'Atlas');
  await expectTitle(page, 'Atlas');
});

test('when the answer to a creation is lost, nothing is created twice', async ({ page }) => {
  const ann = await createPerson('Ann');
  await signIn(page, ann);
  let requests = 0;
  await page.route('**/api/v1/workspaces', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    requests++;
    // The API creates the workspace, but the browser never hears about it.
    await route.fetch();
    await route.abort('connectionreset');
  });
  await field(page, 'Workspace name').fill('Harbor');
  await button(page, 'Create workspace').click();
  await expectTitle(page, 'Harbor');
  expect(requests).toBe(1);
  expect(await ann.send<unknown[]>('GET', '/workspaces')).toHaveLength(1);
});

test('after switching quickly, late answers change nothing', async ({ page }) => {
  const ann = await createPerson('Ann');
  const [alpha, bravo, charlie] = [
    await createWorkspace(ann, 'Alpha'),
    await createWorkspace(ann, 'Bravo'),
    await createWorkspace(ann, 'Charlie'),
  ];
  await signInTo(page, ann, `/w/${charlie.id}`);
  await expectTitle(page, 'Charlie');

  const release: Record<string, () => void> = {};
  const finished: Promise<unknown>[] = [];
  for (const { id } of [alpha, bravo]) {
    const isReleased = new Promise<void>((resolve) => (release[id] = resolve));
    await page.route(`**/api/v1/workspaces/${id}`, (route) => {
      const answer = isReleased.then(async () => {
        // The page may have given up on this request, which is as good.
        await route.continue().catch(() => undefined);
      });
      finished.push(answer);
      return answer;
    });
  }
  for (const name of ['Alpha', 'Bravo', 'Charlie']) await switchTo(page, name);
  await expectTitle(page, 'Charlie');
  release[bravo.id]!();
  release[alpha.id]!();
  await Promise.all(finished);
  await expectTitle(page, 'Charlie');
  await expect(switcher(page)).toContainText('Charlie');
  await expect(page).toHaveURL(`/w/${charlie.id}`);
});

test('two tabs keep their own workspaces', async ({ page, context }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  const atlas = await createWorkspace(ann, 'Atlas');
  await signInTo(page, ann, `/w/${harbor.id}`);
  const other = await context.newPage();
  await other.goto(`/w/${atlas.id}`);
  await expectTitle(other, 'Atlas');
  for (const [tab, name] of [
    [page, 'Harbor'],
    [other, 'Atlas'],
  ] as const) {
    // Pages about the person keep the workspace of their tab, too.
    await tab.getByRole('button', { name: /, account$/ }).click();
    await tab.getByRole('menuitem', { name: 'Your account' }).click();
    await expectTitle(tab, 'Your account');
    await expect(switcher(tab)).toContainText(name);
    await link(tab, 'Overview').click();
    await expectTitle(tab, name);
  }
  await signOut(other);
  await expect(page).toHaveURL(/\/login/);
});

test('a session that ended leads back to the same workspace', async ({ page, context }) => {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
  await context.clearCookies();
  await page.reload();
  await expect(page).toHaveURL(`/login?returnTo=${encodeURIComponent(`/w/${harbor.id}`)}`);
  await enterCredentials(page, ann);
  await expectTitle(page, 'Harbor');
});
