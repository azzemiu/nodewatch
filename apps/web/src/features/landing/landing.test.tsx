import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createBrowserRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { App } from '@/app/app';
import { routes } from '@/app/router/routes';
import { countObservers, setInSight, setReducedMotion } from '@/test/setup';
import { scenarioAt, STAGES } from './demo/scenario';
import { advance, openLandingPage, watchRequests } from './test-page';

watchRequests();

// By its ID, because queries by role read the whole page, and some tests ask hundreds of times.
const outageSection = () => document.querySelector<HTMLElement>('#outage')!;
const outage = () => within(outageSection());
const phase = () => document.querySelector<HTMLElement>('#outage')?.dataset['phase'];
const button = (name: string) => outage().getByRole('button', { name });
const part = (name: string) => outage().getByRole('group', { name }).textContent;
const see = () => setInSight('#outage');
const service = () => part('Service') ?? '';
/** The first button, which leads through the outage. */
const mainButton = () => outageSection().querySelector('button')!;
const isBusy = () => mainButton().getAttribute('aria-disabled') === 'true';

test('the page has one main heading, and every link leads to something that exists', async () => {
  await openLandingPage();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '');
  for (const href of links) {
    if (href.startsWith('/#')) {
      const target = document.getElementById(href.slice(2));
      expect(target?.tabIndex, href).toBe(-1);
    } else expect(['/', '/status', '/login', '/register', '#main']).toContain(href);
  }
  // An account is all there is so far, and the page says so.
  expect(document.body.textContent).not.toMatch(/sign up|free trial|pricing|trusted by/i);
  expect(document.body.textContent).toMatch(/In development.*sample data/);
  expect(document.body.textContent).toMatch(/Workspaces and monitoring are still in development/);
  within(screen.getByRole('contentinfo')).getByRole('navigation', { name: 'Footer' });
});

test('the outage starts by itself once it is visible, and stops for two decisions', async () => {
  await openLandingPage();
  advance(8_000);
  expect(phase()).toBe('ready');
  see();
  expect(screen.getByRole('region', { name: 'Sample outage' })).toBe(outageSection());
  expect(outage().getAllByRole('button')[0]).toBe(mainButton());
  expect(part('Service')).toBe('Customer portalHealthy');
  expect(part('Incident')).toBe('No incident');
  advance(9_000);
  expect(phase()).toBe('awaiting-acknowledgement');
  expect(part('Service')).toContain('Down');
  expect(part('Incident')).toContain('Open');
  expect(part('Task')).toContain('To do, Sam Okafor');
  expect(outage().getByRole('status').textContent).toContain('You can acknowledge');
  advance(20_000);
  expect(phase()).toBe('awaiting-acknowledgement');

  fireEvent.click(button('Acknowledge'));
  expect(part('Incident')).toContain('Acknowledged');
  expect(part('Task')).toContain('In progress');
  advance(5_000);
  // The service works again, and the incident is still not resolved.
  expect(part('Service')).toContain('Healthy');
  expect(part('Incident')).toContain('Acknowledged');
  advance(20_000);
  fireEvent.click(button('Resolve'));
  expect(part('Incident')).toContain('Resolved');
  expect(part('Task')).toContain('Done');
  button('Run it again');
});

test('one button leads through the outage and ignores accidental presses', async () => {
  await openLandingPage();
  see();
  const main = button('Start the outage');
  main.focus();
  fireEvent.click(main);
  expect(isBusy()).toBe(true);
  fireEvent.click(main);
  advance(7_000);
  // The second click of a double click, and a key that is held.
  fireEvent.click(main, { detail: 2 });
  expect(fireEvent.keyDown(main, { key: 'Enter', repeat: true })).toBe(false);
  expect(phase()).toBe('awaiting-acknowledgement');
  expect(document.activeElement).toBe(main);
  expect(button('Acknowledge')).toBe(main);
});

test('a decision is offered only while the page shows its reason', async () => {
  await openLandingPage();
  see();
  fireEvent.click(button('Start the outage'));
  const seen: string[] = [];
  const follow = () => {
    for (let time = 0; time < 7_000; time += 50) {
      act(() => {
        vi.advanceTimersByTime(50);
      });
      const line = `${mainButton().textContent} | ${service()}`;
      if (line !== seen.at(-1)) seen.push(line);
      if (!isBusy()) return;
    }
  };
  follow();
  fireEvent.click(button('Acknowledge'));
  follow();
  expect(seen).toEqual([
    'Detecting… | Customer portalHealthy',
    'Detecting… | Customer portalHealthy1 of 3 checks failed',
    'Detecting… | Customer portalHealthy2 of 3 checks failed',
    'Detecting… | Customer portalDown3 of 3 checks failed',
    'Acknowledge | Customer portalDown3 of 3 checks failed',
    'Recovering… | Customer portalDown5 failures in a row',
    'Recovering… | Customer portalDown11 failures in a row',
    'Recovering… | Customer portalDown1 of 2 checks passed',
    // Healthy first, and only then the decision.
    'Recovering… | Customer portalHealthy',
    'Resolve | Customer portalHealthy',
  ]);
});

test('reset and replay work at every stage', async () => {
  await openLandingPage();
  see();
  const stage = () => document.querySelector<HTMLElement>('#outage')?.dataset['stage'];
  for (const last of STAGES.slice(STAGES.indexOf('first-failure'))) {
    fireEvent.click(mainButton());
    for (let time = 0; time < 20_000 && stage() !== last; time += 100) {
      if (!isBusy()) fireEvent.click(mainButton());
      advance(100);
    }
    expect(stage()).toBe(last);
    fireEvent.click(button('Reset'));
    expect([phase(), stage()]).toEqual(['ready', 'successful-check']);
    expect(service()).toBe('Customer portalHealthy');
    expect(part('Task')).toBe('No task');
    // No timer of the run before continues.
    advance(8_000);
    expect(phase()).toBe('ready');
  }
});

test('reset ends the outage for good', async () => {
  await openLandingPage();
  see();
  advance(4_500);
  expect(phase()).toBe('detecting');
  fireEvent.click(button('Reset'));
  advance(20_000);
  expect(phase()).toBe('ready');
  expect(part('Incident')).toBe('No incident');
});

test('the outage pauses while it is out of sight', async () => {
  await openLandingPage();
  see();
  fireEvent.click(button('Start the outage'));
  setInSight('#outage', false);
  advance(20_000);
  expect(phase()).toBe('detecting');
  expect(vi.getTimerCount()).toBe(0);
  see();
  advance(7_000);
  expect(phase()).toBe('awaiting-acknowledgement');
});

test('links to the outage start it from the beginning, each time', async () => {
  await openLandingPage();
  see();
  for (const link of screen.getAllByRole('link', { name: 'Run the outage' })) {
    advance(12_000);
    vi.useRealTimers();
    fireEvent.click(link);
    await waitFor(() => expect(phase()).toBe('detecting'));
    vi.useFakeTimers();
  }
});

test('with reduced motion, nothing starts by itself and each step shows its result', async () => {
  setReducedMotion(true);
  await openLandingPage();
  see();
  advance(10_000);
  expect(phase()).toBe('ready');
  fireEvent.click(button('Start the outage'));
  expect(phase()).toBe('awaiting-acknowledgement');
  fireEvent.click(button('Acknowledge'));
  expect(phase()).toBe('awaiting-resolution');
  fireEvent.click(button('Resolve'));
  expect(phase()).toBe('resolved');
});

test('leaving the page ends its timers and observers', async () => {
  const { unmount } = await openLandingPage();
  see();
  expect(countObservers()).toBeGreaterThan(0);
  unmount();
  expect(countObservers()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

test('the visitor lets checks fail and sees what follows', async () => {
  await openLandingPage();
  const section = within(screen.getByRole('region', { name: 'One failed check proves nothing.' }));
  const check = (number: number) => section.getByRole('button', { name: `Check ${number} fails` });
  const status = section.getByRole('status');
  expect(check(5).getAttribute('aria-pressed')).toBe('true');
  expect(status.textContent).toContain('Healthy, no incident');
  fireEvent.click(check(6));
  fireEvent.click(check(7));
  expect(status.textContent).toContain('Healthy again, incident still open');
  fireEvent.click(check(6));
  expect(status.textContent).toContain('Healthy, no incident');
  fireEvent.click(section.getByRole('button', { name: 'Outage' }));
  expect(section.getAllByRole('button', { name: /^Check/, pressed: true })).toHaveLength(5);
  // The example that is shown is marked, until a check changes.
  expect(section.getByRole('button', { name: 'Outage', pressed: true })).toBeTruthy();
  fireEvent.click(check(1));
  expect(section.queryByRole('button', { name: 'Outage', pressed: true })).toBeNull();
});

test('the inventory tells what is checked and who is responsible', async () => {
  await openLandingPage();
  const list = within(screen.getByRole('list', { name: 'Sample assets' }));
  const choose = (name: RegExp) => {
    fireEvent.click(list.getByRole('button', { name }));
    expect(list.getAllByRole('button', { pressed: true })).toHaveLength(1);
    return document.querySelector('#inventory [role=status]')?.textContent;
  };
  expect(choose(/Help desk/)).toMatch(/every minute.*the task goes to Mira Novak/);
  expect(choose(/Staff wiki/)).toContain('unknown, not healthy');
  expect(choose(/File server/)).toContain('without a check');
  // Only services have a line to the checks.
  expect(document.querySelectorAll('#inventory .landing-route[data-active=true]')).toHaveLength(1);
  expect(choose(/Office switch/)).toContain('Nobody owns it yet');
});

test('the board follows the roles, and the focus follows the card', async () => {
  await openLandingPage();
  const board = within(
    screen.getByRole('region', { name: 'Repairs and planned work share one board.' }),
  );
  const column = (name: string) => within(board.getByRole('group', { name }));
  fireEvent.click(board.getByRole('button', { name: 'Start: Restore Customer portal' }));
  column('In progress').getByText('Incident: Acknowledged');
  expect(document.activeElement?.textContent).toContain('Restore Customer portal');

  expect(board.getByRole('status').textContent).toContain('also acknowledged');
  fireEvent.click(board.getByRole('radio', { name: /Lena/ }));
  expect(board.queryAllByRole('button', { name: /:/ })).toHaveLength(0);
  // The news of Sam must not hide why the buttons are gone.
  expect(board.getByRole('status').textContent).toContain('no buttons');
  board.getByText('Unassigned');
  fireEvent.click(board.getByRole('radio', { name: /Mira/ }));
  fireEvent.click(board.getByRole('button', { name: 'Finish: Renew help desk certificate' }));
  column('Done').getByText('Renew help desk certificate');
  fireEvent.click(board.getByRole('button', { name: 'Reset board' }));
  column('To do').getByText('Restore Customer portal');
});

test('the slider moves the dashboard through the outage', async () => {
  await openLandingPage();
  const slider = screen.getByRole('slider', { name: 'Moment of the outage' });
  const figure = () => document.querySelector('[data-figure="Open incidents"]')?.textContent;
  STAGES.forEach((stage, index) => {
    act(() => {
      fireEvent.change(slider, { target: { value: String(index) } });
    });
    const { clock, incidents } = scenarioAt(stage);
    expect(slider.getAttribute('aria-valuetext')).toContain(clock);
    const open = incidents.filter(({ state }) => state !== 'Resolved').length;
    expect(figure()).toMatch(new RegExp(`${open}$`));
    // The number of failures continues after the outage is confirmed.
    const text = document.querySelector('[data-dashboard]')?.textContent ?? '';
    expect(text).not.toMatch(/(?:[4-9]|\d\d) of 3 checks/);
    if (stage === 'acknowledged') expect(text).toContain('Acknowledged at 10:45');
    // The service works again, but nobody resolved the incident.
    expect(text.includes('Service recovered at 10:53')).toBe(stage === 'recovered');
    if (stage === 'first-success') expect(text).toMatch(/Down.*1 of 2 checks passed/);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Recovered' }));
  expect(slider.getAttribute('aria-valuetext')).toContain('10:53');
  expect(document.querySelector('[data-dashboard] [inert]')).not.toBeNull();
});

test('the header shows which section is read', async () => {
  await openLandingPage();
  const main = within(screen.getByRole('navigation', { name: 'Main' }));
  const current = () => document.querySelector('header [aria-current]')?.textContent;
  expect(current()).toBeUndefined();
  for (const name of ['Detection', 'Inventory', 'Board', 'Overview', 'Questions']) {
    const id = main.getByRole('link', { name }).getAttribute('href')?.slice(2);
    setInSight(`#${id}`);
    expect(current()).toBe(name);
  }
  setInSight('#questions', false);
  expect(current()).toBeUndefined();
});

test('the questions open and close', async () => {
  await openLandingPage();
  const question = screen.getByRole('button', { name: 'Does an incident close by itself?' });
  fireEvent.click(question);
  screen.getByText(/A person then writes down what helped/);
  fireEvent.click(question);
  expect(question.getAttribute('aria-expanded')).toBe('false');
});

test('the closing drawing appears once and stays', async () => {
  await openLandingPage();
  // A clipped element is never visible to an observer.
  expect(document.querySelector('[data-closing]')?.className).not.toContain('landing-reveal');
  const isSeen = () =>
    document.querySelector<HTMLElement>('.landing-reveal')?.dataset['seen'] === 'true';
  expect(isSeen()).toBe(false);
  setInSight('[data-closing]');
  expect(isSeen()).toBe(true);
  setInSight('[data-closing]', false);
  expect(isSeen()).toBe(true);
});

test('an address that is changed by hand also leads to its section', async () => {
  render(<App router={createBrowserRouter(routes)} />);
  await screen.findByRole('heading', { level: 1 });
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
  try {
    // The browser creates this entry, so it has no key of the router.
    window.location.hash = 'board';
    await waitFor(() => expect(document.activeElement?.id).toBe('board'));
    expect(scrolled.mock.contexts).toEqual([document.activeElement]);
  } finally {
    scrolled.mockRestore();
    window.history.replaceState(null, '', '/');
  }
});
