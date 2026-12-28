import { expect, type Locator, type Page, test as base } from '@playwright/test';

/** Every page of the navigation, in its order. Settings stand apart from the others. */
const PAGES = [
  { name: 'For you', path: 'inbox', content: /^Now/ },
  { name: 'Incidents', path: 'incidents', content: /No response yet/ },
  { name: 'Assets', path: 'assets', content: /Customer portal/ },
  { name: 'Tasks', path: 'tasks', content: /In progress/ },
  { name: 'Members', path: 'members', content: /Jonas Berg/ },
  { name: 'Settings', path: 'settings', content: /Roles and permissions/ },
  { name: 'Overview', path: 'overview', content: /Needs attention/ },
] as const;
type Destination = (typeof PAGES)[number];
const byName = (name: Destination['name']) => PAGES.find((page) => page.name === name)!;

const test = base.extend<{ problems: string[] }>({
  baseURL: ({}, use) => use(process.env['PROTOTYPE_URL']), // eslint-disable-line no-empty-pattern
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type())) problems.push(message.text());
      });
      await use(problems);
      expect(problems, 'errors in the console').toEqual([]);
    },
    { auto: true },
  ],
});

async function open(page: Page, query = '', path = 'overview') {
  await page.goto(`/dev/concepts/4/${path}?preview=clean${query}`);
  await expect(page.getByRole('main')).toBeVisible();
}
/** Names also contain a counter, and the logo stands before the name of the workspace. */
const entry = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^(Nodewatch )?${name}\\b`) }).first();
const collapse = (page: Page) => page.getByRole('button', { name: 'Collapse the sidebar' });
const expand = (page: Page) => page.getByRole('button', { name: 'Expand the sidebar' });

/** Presses the middle of what a person sees, whatever else may lie there. */
async function press(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
}

async function expectPage(page: Page, { name, path, content }: Destination) {
  await expect(page).toHaveURL(new RegExp(`/dev/concepts/4/${path}\\?`));
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(new RegExp(`^${name}`));
  await expect(main.getByText(content).filter({ visible: true }).first()).toBeVisible();
  // One entry is marked, and it is this one.
  const marked = page.locator(
    'nav[aria-label=Main] ~ * button[aria-current=page], nav[aria-label=Main] button[aria-current=page]',
  );
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText(name);
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const density of ['comfortable', 'compact'] as const) {
    test.describe(`${colorScheme}, ${density}`, () => {
      test.use({ colorScheme, viewport: { width: 1440, height: 900 } });

      for (const mode of ['expanded', 'collapsed'] as const) {
        test(`one click opens each page from the ${mode} sidebar`, async ({ page }) => {
          await open(page, `&density=${density}`);
          if (mode === 'collapsed') await press(page, collapse(page));
          const toggle = mode === 'collapsed' ? expand(page) : collapse(page);
          // The second round starts on every page once more, with everything already loaded.
          for (const destination of [...PAGES, ...PAGES]) {
            await press(page, entry(page, destination.name));
            await expectPage(page, destination);
            await expect(toggle).toBeVisible();
          }
        });
      }
    });
  }
}

test.describe('the collapsed sidebar', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ page }) => {
    await open(page);
    await press(page, collapse(page));
    await expect(expand(page)).toBeVisible();
  });

  test('opens pages after the hint has appeared, and the hint takes no clicks', async ({
    page,
  }) => {
    const assets = entry(page, 'Assets');
    await assets.hover();
    const hint = page.locator('[data-slot=tooltip-content]');
    await expect(hint).toHaveText(/^Assets/);
    const isCovering = await hint.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      return (
        top !== null && (element.contains(top) || top.contains(element)) && top !== document.body
      );
    });
    expect(isCovering).toBe(false);
    await press(page, assets);
    await expectPage(page, byName('Assets'));
    await expect(hint).toHaveCount(0);
  });

  test('works with the keyboard alone', async ({ page }) => {
    await expand(page).focus();
    await page.keyboard.press('Shift+Tab');
    await entry(page, 'Create').focus();
    for (const [name, key] of [
      ['For you', 'Enter'],
      ['Incidents', 'Space'],
      ['Assets', 'Enter'],
      ['Tasks', 'Space'],
      ['Members', 'Enter'],
    ] as const) {
      // Notifications and pages that were opened before get the focus on the way.
      while (!(await entry(page, name).evaluate((element) => element === document.activeElement))) {
        await page.keyboard.press('Tab');
      }
      const outline = await entry(page, name).evaluate((element) => {
        const { outlineStyle, boxShadow } = getComputedStyle(element);
        return outlineStyle !== 'none' || boxShadow !== 'none';
      });
      expect(outline, `${name} shows the focus`).toBe(true);
      await page.keyboard.press(key);
      await expectPage(page, byName(name));
      await expect(expand(page)).toBeVisible();
    }
  });

  test('gives access to everything else', async ({ page }) => {
    await press(page, entry(page, 'Harbor Logistics'));
    await expect(page.getByRole('dialog', { name: 'Workspaces' })).toBeVisible();
    await page.keyboard.press('Escape');

    await press(page, entry(page, 'Search'));
    await expect(page.getByRole('combobox', { name: 'Search and commands' })).toBeVisible();
    await page.keyboard.press('Escape');

    await press(page, entry(page, 'Create'));
    await page.getByRole('menuitem', { name: /Create task/ }).click();
    await expect(page.getByRole('dialog', { name: 'Create task' })).toBeVisible();
    await page.keyboard.press('Escape');

    await press(page, entry(page, 'Notifications'));
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await panel
      .getByRole('button', { name: /Customer portal is down/ })
      .first()
      .click();
    await expectPage(page, byName('Incidents'));

    await press(page, entry(page, 'Theme and density'));
    await page.getByRole('button', { name: 'Compact' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
    await page.keyboard.press('Escape');

    await press(page, entry(page, 'Mira Novak'));
    await page.getByRole('menuitem', { name: 'Your account' }).click();
    await expect(page).toHaveURL(/4\/account/);

    await press(page, entry(page, 'Preview controls'));
    await expect(page.getByLabel('Your role')).toBeVisible();
    await expect(expand(page)).toBeVisible();
  });

  test('needs one click also while a menu is open', async ({ page }) => {
    for (const [opener, destination] of [
      ['Create', 'Tasks'],
      ['Mira Novak', 'Assets'],
      ['Notifications', 'Members'],
      ['Harbor Logistics', 'Settings'],
    ] as const) {
      await press(page, entry(page, opener));
      await expect(entry(page, opener)).toHaveAttribute('aria-expanded', 'true');
      await press(page, entry(page, destination));
      await expectPage(page, byName(destination));
    }
  });

  test('stays usable after changing back and forth, and keeps the focus', async ({ page }) => {
    for (const name of ['Assets', 'Tasks', 'Members', 'Overview'] as const) {
      await expand(page).focus();
      await page.keyboard.press('Enter');
      await expect(collapse(page)).toBeFocused();
      await press(page, entry(page, name));
      await expectPage(page, byName(name));
      await collapse(page).focus();
      await page.keyboard.press('Space');
      await expect(expand(page)).toBeFocused();
      const next = name === 'Assets' ? 'Incidents' : 'Assets';
      await press(page, entry(page, next));
      await expectPage(page, byName(next));
    }
  });

  test('stays collapsed after a reload', async ({ page }) => {
    await page.reload();
    await expect(expand(page)).toBeVisible();
    await press(page, entry(page, 'Tasks'));
    await expectPage(page, byName('Tasks'));
  });
});

test('a closing panel takes neither the click nor the Escape key', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // The panel of the workspaces lies over the search, and fades after it was closed.
  await press(page, entry(page, 'Harbor Logistics'));
  await expect(page.getByRole('dialog', { name: 'Workspaces' })).toBeVisible();
  await page.keyboard.press('Escape');
  await press(page, entry(page, 'Search'));
  const search = page.getByRole('combobox', { name: 'Search and commands' });
  await expect(search).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toHaveCount(0);
});

test('dialogs give the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await entry(page, 'Search').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Search and commands' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(entry(page, 'Search')).toBeFocused();

  await entry(page, 'Create').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: /Create task/ }).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Create task' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(entry(page, 'Create')).toBeFocused();
});

test('pages open as they were left', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await press(page, entry(page, 'Tasks'));
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByLabel('Search tasks').fill('certificate');
  await press(page, entry(page, 'Overview'));
  await expectPage(page, byName('Overview'));
  await press(page, entry(page, 'Tasks'));
  await expect(page).toHaveURL(/view=list/);
  await expect(page.getByLabel('Search tasks')).toHaveValue('certificate');
});

for (const [width, height] of [
  [768, 1024],
  [1024, 768],
  [1279, 720],
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`navigation works at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await expect(width < 1280 ? expand(page) : collapse(page)).toBeVisible();
    for (const destination of PAGES) {
      await press(page, entry(page, destination.name));
      await expectPage(page, destination);
    }
  });
}

test('navigation survives every change between phone, tablet and desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await press(page, entry(page, 'Incidents'));
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(expand(page)).toBeVisible();
  await expectPage(page, byName('Incidents'));
  await press(page, entry(page, 'Tasks'));
  await expectPage(page, byName('Tasks'));

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(expand(page)).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: 'Main' });
  await expect(tabs.locator('[aria-current=page]')).toContainText('Tasks');
  await press(page, entry(page, 'Overview'));
  await expect(page).toHaveURL(/4\/overview/);
  await press(page, tabs.getByRole('button', { name: 'More' }));
  await page.getByRole('menuitem', { name: 'Assets' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Assets/);

  await page.setViewportSize({ width: 900, height: 800 });
  await expectPage(page, byName('Assets'));
  await press(page, entry(page, 'Members'));
  await expectPage(page, byName('Members'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(collapse(page)).toBeVisible();
  await expectPage(page, byName('Members'));
});
