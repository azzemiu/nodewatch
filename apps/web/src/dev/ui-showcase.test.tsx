import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, matchRoutes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { mockFetch } from '@/test/mock-api';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Loads the route table again, because it reads the mode only once. */
async function loadRoutes(isDevelopment: boolean) {
  vi.stubEnv('DEV', isDevelopment);
  vi.resetModules();
  return (await import('@/app/router/routes')).routes;
}

test('the address exists only in development', async () => {
  const lastPath = async (isDevelopment: boolean) =>
    matchRoutes(await loadRoutes(isDevelopment), '/dev/ui')?.at(-1)?.route.path;
  expect(await lastPath(true)).toBe('dev/ui');
  expect(await lastPath(false)).toBe('*');
});

test('shows all sections without requests, and names all controls', async () => {
  const fetch = mockFetch(() => {
    throw new Error('The showcase must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  render(<App router={createMemoryRouter(routes, { initialEntries: ['/dev/ui'] })} />);
  await screen.findByRole('heading', { level: 1, name: 'UI components' }, { timeout: 10_000 });

  const links = within(screen.getByRole('navigation', { name: 'Sections' })).getAllByRole('link');
  for (const link of links) {
    expect(document.querySelector(`section${link.getAttribute('href')}`)).not.toBeNull();
  }
  expect(document.querySelectorAll('main section')).toHaveLength(links.length);

  for (const role of ['button', 'textbox', 'checkbox', 'switch', 'radio', 'combobox', 'tab']) {
    expect(screen.getAllByRole(role).length).toBe(screen.getAllByRole(role, { name: /\S/ }).length);
  }
  const branding = within(screen.getByRole('region', { name: 'Branding' }));
  for (const size of [16, 20, 24, 32, 48, 64, 128, 120, 152, 180, 240]) {
    expect(branding.getAllByText(`${size} px`)).toHaveLength(1);
  }
  expect(fetch).not.toHaveBeenCalled();
});
