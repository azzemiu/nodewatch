import type { Locator, Page } from '@playwright/test';
import { createPerson, createWorkspace, type Person } from '../support/api.js';
import { expectTitle, link, signInTo, switcher } from '../support/steps.js';
import { expect, test } from '../support/test.js';

// What went wrong in the prototype of the navigation must not come back. These tests use the
// pointer and the keyboard like a person, because clicks of scripts reach covered controls, too.

const collapse = (page: Page) => page.getByRole('button', { name: 'Collapse the sidebar' });
const expand = (page: Page) => page.getByRole('button', { name: 'Expand the sidebar' });
const account = (page: Page) => page.getByRole('button', { name: /, account$/ });
const appearance = (page: Page) => page.getByRole('button', { name: 'Appearance' });
const hints = (page: Page) => page.locator('[data-slot=tooltip-content]');

/** Presses the middle of what a person sees, whatever else may lie there. */
async function press(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  // Nobody hits what still slides in. Whether something covers it is what these tests are about,
  // so nothing else is checked.
  await target.evaluate(async (element) => {
    // On a busy computer, a menu stands still for some frames before it starts to slide in.
    for (let part: Element | null = element; part; part = part.parentElement) {
      const running = part
        .getAnimations()
        .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity);
      await Promise.allSettled(running.map(({ finished }) => finished));
    }
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let last = ''; ; await nextFrame()) {
      const { x, y } = element.getBoundingClientRect();
      if (last === `${x} ${y}`) return;
      last = `${x} ${y}`;
    }
  });
  await expect(target).toBeInViewport();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
}

/**
 * Moves on with the Tab key, and checks that the focus can be seen. Like Safari, WebKit leaves out
 * all links on some systems, even on an empty page. There, the focus is set, and only the rest of
 * the keyboard is tested.
 */
async function tabTo(page: Page, target: Locator): Promise<void> {
  const isFocused = () => target.evaluate((element) => element === document.activeElement);
  const expectOutline = async () =>
    expect(await target.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
  for (let steps = 0; steps < 30; steps++) {
    await page.keyboard.press('Tab');
    if (await isFocused()) return expectOutline();
  }
  const isWebKit = page.context().browser()?.browserType().name() === 'webkit';
  if (isWebKit && (await target.evaluate((element) => element.tagName === 'A'))) {
    await target.focus();
    return expectOutline();
  }
  throw new Error('The keyboard does not reach this control');
}

/** Opens one page after the other. Every step is a single activation. */
async function visitEverything(page: Page, use: (target: Locator) => Promise<void>) {
  await use(account(page));
  await use(page.getByRole('menuitem', { name: 'Your account' }));
  await expectTitle(page, 'Your account');
  await use(link(page, 'Overview'));
  await expectTitle(page, 'Harbor');
  await expect(link(page, 'Overview')).toHaveAttribute('aria-current', 'page');
  await use(switcher(page));
  await use(link(page, 'All workspaces'));
  await expectTitle(page, 'Your workspaces');
  await use(switcher(page));
  await use(page.getByRole('dialog').getByRole('link', { name: 'Create workspace' }));
  await expectTitle(page, 'Create a workspace');
  await use(switcher(page));
  await use(page.getByRole('dialog').getByRole('link', { name: /^Atlas/ }));
  await expectTitle(page, 'Atlas');
  await use(switcher(page));
  await use(page.getByRole('dialog').getByRole('link', { name: /^Harbor/ }));
  await expectTitle(page, 'Harbor');
}

async function open(page: Page): Promise<Person> {
  const ann = await createPerson('Ann');
  const harbor = await createWorkspace(ann, 'Harbor');
  await createWorkspace(ann, 'Atlas');
  await signInTo(page, ann, `/w/${harbor.id}`);
  await expectTitle(page, 'Harbor');
  return ann;
}

test.describe('large screens', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const mode of ['expanded', 'collapsed'] as const) {
    test(`one click is enough everywhere in the ${mode} sidebar`, async ({ page }) => {
      await open(page);
      if (mode === 'collapsed') await press(page, collapse(page));
      const toggle = mode === 'collapsed' ? expand(page) : collapse(page);
      // The second round starts with everything already loaded.
      for (let round = 0; round < 2; round++) {
        await visitEverything(page, (target) => press(page, target));
        await expect(toggle).toBeVisible();
      }
    });
  }

  test('the collapsed sidebar works with the keyboard alone', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Control+b');
    await expect(expand(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await tabTo(page, account(page));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Your account' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectTitle(page, 'Your account');
    // Continues on the page, and not in the menu that is gone.
    await expect(page.getByRole('main')).toBeFocused();
    await tabTo(page, link(page, 'Overview'));
    await page.keyboard.press('Enter');
    await expectTitle(page, 'Harbor');
    await tabTo(page, switcher(page));
    await page.keyboard.press('Space');
    const panel = page.getByRole('dialog', { name: 'Workspaces' });
    await expect(panel.getByRole('link', { name: /^Harbor/ })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(panel.getByRole('link', { name: /^Atlas/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectTitle(page, 'Atlas');
  });

  test('hints name the icons, take no clicks, and never pile up', async ({ page }) => {
    await open(page);
    // Touched while they still have their labels.
    for (const target of [switcher(page), appearance(page), account(page)]) await target.hover();
    await press(page, collapse(page));
    await expect(expand(page)).toBeVisible();
    await page.getByRole('main').hover();
    await expect(hints(page)).toHaveCount(0);

    await page.getByRole('navigation').getByText('Incidents').locator('..').hover();
    await expect(hints(page)).toHaveText(/^Incidents, planned/);
    await link(page, 'Overview').hover();
    await expect(hints(page)).toHaveText(/^Overview/);
    const isCovering = await hints(page).evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      return top !== null && element.contains(top);
    });
    expect(isCovering).toBe(false);
  });

  test('closing gives the focus back, and one click leaves an open menu', async ({ page }) => {
    await open(page);
    await press(page, collapse(page));
    for (const target of [switcher(page), appearance(page), account(page)]) {
      await press(page, target);
      await expect(target).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(target).toHaveAttribute('aria-expanded', 'false');
      await expect(target).toBeFocused();
    }
    for (const target of [switcher(page), appearance(page), account(page)]) {
      await press(page, target);
      await expect(target).toHaveAttribute('aria-expanded', 'true');
      await press(page, link(page, 'Overview'));
      await expect(target).toHaveAttribute('aria-expanded', 'false');
    }
    await press(page, expand(page));
    await expect(collapse(page)).toBeVisible();
  });

  test('changing the sidebar never makes the page wider', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const root = document.documentElement;
      const measure = () => {
        const widest = Math.max(Number(root.dataset['widest'] ?? 0), root.scrollWidth);
        root.dataset['widest'] = String(widest);
        requestAnimationFrame(measure);
      };
      measure();
    });
    await press(page, collapse(page));
    await press(page, expand(page));
    await expect(collapse(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-widest', '1440');
  });

  test('theme, density and sidebar survive a reload', async ({ page }) => {
    await open(page);
    await press(page, collapse(page));
    await press(page, appearance(page));
    await page.getByText('Dark', { exact: true }).click();
    await page.getByText('Compact', { exact: true }).click();
    const look = () =>
      page.evaluate(() => {
        const { classList, dataset } = document.documentElement;
        return [classList.contains('dark'), dataset['density'], dataset['frame']];
      });
    expect(await look()).toEqual([true, 'compact', 'app']);
    await page.reload();
    await expectTitle(page, 'Harbor');
    expect(await look()).toEqual([true, 'compact', 'app']);
    await expect(expand(page)).toBeVisible();
    // Public pages have no density and their own colors.
    await page.goto('/status');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect((await look())[2]).toBeUndefined();
  });
});

test('tablets start with the collapsed sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await open(page);
  await press(page, expand(page));
  await visitEverything(page, (target) => press(page, target));
  await expect(collapse(page)).toBeVisible();
});

test('phones have everything in one menu, without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const openMenu = () => press(page, page.getByRole('button', { name: 'Menu' }));
  await openMenu();
  await menu.getByRole('link', { name: 'Your account' }).click();
  await expectTitle(page, 'Your account');
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
  await openMenu();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();
  await openMenu();
  await press(page, menu.getByRole('link', { name: 'Overview' }));
  await expectTitle(page, 'Harbor');
  await press(page, switcher(page));
  await press(page, page.getByRole('dialog').getByRole('link', { name: /^Atlas/ }));
  await expectTitle(page, 'Atlas');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await openMenu();
  await menu.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/login');
});
