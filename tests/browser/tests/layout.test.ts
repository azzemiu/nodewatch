import type { Page } from '@playwright/test';
import { createPerson, createWorkspace } from '../support/api.js';
import { expectTitle, link, signInTo } from '../support/steps.js';
import { expect, test } from '../support/test.js';

/** How far the page can be scrolled sideways, in the window and in the frame of the application. */
const readOverflow = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector('main');
    return Math.max(
      document.documentElement.scrollWidth - window.innerWidth,
      main ? main.scrollWidth - main.clientWidth : 0,
    );
  });

test('both buttons of a new workspace are inside of its card', async ({ page }) => {
  const ann = await createPerson('Ann');
  await createWorkspace(ann, 'Harbor');
  await signInTo(page, ann, '/app/workspaces/new');
  const form = page.getByRole('form', { name: 'Create a workspace' });
  for (const width of [1366, 768, 320]) {
    await page.setViewportSize({ width, height: 800 });
    // All at once, because the page glides when the sidebar changes.
    const sticksOut = () =>
      form.evaluate((element) => {
        const outer = element.getBoundingClientRect();
        return [...element.querySelectorAll('a, button')]
          .filter((control) => {
            const { left, right } = control.getBoundingClientRect();
            return left < outer.left - 0.5 || right > outer.right + 0.5;
          })
          .map(({ textContent }) => textContent);
      });
    await expect(link(page, 'Cancel')).toBeVisible();
    await expect.poll(sticksOut, { message: `at ${width} pixels` }).toEqual([]);
  }
});

test('text of twice the size fits on the smallest phone', async ({ page }) => {
  const ann = await createPerson('Ann');
  const { id } = await createWorkspace(ann, 'Harbor');
  await page.setViewportSize({ width: 320, height: 640 });
  const expectToFit = async (path: string) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // With the results, which are wider than what stands there before.
    await page.waitForLoadState('networkidle');
    // As a larger font size in the settings of the browser.
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await expect.poll(() => readOverflow(page), { message: path }).toBeLessThanOrEqual(0);
  };
  for (const path of ['/', '/login', '/register', '/forgot-password', '/status']) {
    await expectToFit(path);
  }
  await signInTo(page, ann);
  await expectTitle(page, 'Harbor');
  for (const path of [
    '/app/workspaces',
    '/app/workspaces/new',
    '/app/account',
    '/app/account/security',
    `/w/${id}`,
    `/w/${id}/members`,
    `/w/${id}/members?view=invitations`,
    `/w/${id}/settings`,
    `/w/${id}/settings/roles`,
    `/w/${id}/settings/danger-zone`,
  ]) {
    await expectToFit(path);
  }
});
