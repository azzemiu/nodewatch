import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, type RouteObject } from 'react-router';
import { beforeAll, expect, test, vi } from 'vitest';
import { healthy, mockFetch, ready } from '@/test/mock-api';
import { App } from './app';
import { ErrorBoundary } from './providers/error-boundary';
import { RouteError } from './router/route-error';
import { routes } from './router/routes';

const START = 'Know it’s down. Know who’s on it.';

// Compiling the page can take longer than a query waits, when the computer is busy.
beforeAll(() => import('@/pages/landing-page'));

function open(path: string, tree: RouteObject[] = routes) {
  render(<App router={createMemoryRouter(tree, { initialEntries: [path] })} />);
}

function Broken(): never {
  throw new Error('secret detail');
}

test('the start page leads to the status page', async () => {
  mockFetch((url) => (url.endsWith('ready') ? ready() : healthy()));
  open('/');
  await screen.findByRole('heading', { level: 1, name: START });
  expect(document.title).toBe('Nodewatch');
  const banner = within(screen.getByRole('banner'));
  expect(banner.getByRole('link', { name: 'Nodewatch' }).getAttribute('href')).toBe('/');
  // The logo contains the name, so no text repeats it.
  expect(banner.queryByText('Nodewatch')).toBeNull();

  fireEvent.click(screen.getByRole('link', { name: 'View system status' }));
  await screen.findByRole('heading', { level: 1, name: 'System Status' });
  await screen.findByText('System operational');
  expect(document.title).toBe('System Status · Nodewatch');
  expect(document.activeElement).toBe(screen.getByRole('main'));
  const docs = screen.getByRole<HTMLAnchorElement>('link', { name: /API documentation/ });
  expect(docs.href).toBe('http://localhost:3000/docs');
});

test('unknown addresses lead back to the application', async () => {
  open('/no/such/page');
  await screen.findByRole('heading', { name: 'Page not found' });
  fireEvent.click(screen.getByRole('link', { name: 'Go to start page' }));
  await screen.findByRole('heading', { level: 1, name: START });
});

test('an error in a page keeps the layout and shows no details', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const layout = routes[0]?.children?.[0];
  const children = [{ errorElement: <RouteError />, children: [{ path: '*', Component: Broken }] }];
  open('/broken', [{ ...layout, children } as RouteObject]);
  expect((await screen.findByRole('alert')).textContent).toContain('Something went wrong');
  screen.getByRole('banner');
  screen.getByRole('img', { name: 'Nodewatch' });
  expect(document.body.textContent).not.toContain('secret detail');
});

test('the error boundary replaces a broken application', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
  screen.getByRole('button', { name: 'Reload page' });
  screen.getByRole('img', { name: 'Nodewatch' });
  expect(document.body.textContent).not.toContain('secret detail');
});
