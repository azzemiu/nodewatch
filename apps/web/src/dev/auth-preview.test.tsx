import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, matchRoutes } from 'react-router';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { mockFetch } from '@/test/mock-api';

// Compiled here once, because the tests load the modules again, and that must not take their time.
beforeAll(() =>
  Promise.all([import('@/app/router/routes'), import('@/app/app'), import('./auth-preview')]),
);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test('the address exists only in development', async () => {
  for (const [isDevelopment, path] of [
    [true, 'dev/auth'],
    [false, '*'],
  ] as const) {
    vi.stubEnv('DEV', isDevelopment);
    vi.resetModules();
    const { routes } = await import('@/app/router/routes');
    expect(matchRoutes(routes, '/dev/auth')?.at(-1)?.route.path).toBe(path);
  }
});

test('shows the layout and an invented result, and sends and stores nothing', async () => {
  const fetch = mockFetch(() => {
    throw new Error('The preview must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  const router = createMemoryRouter(routes, { initialEntries: ['/dev/auth?state=try'] });
  render(<App router={router} />);
  await screen.findByRole(
    'heading',
    { level: 1, name: 'Sign in to Nodewatch' },
    { timeout: 10_000 },
  );
  // Every link leads to a page that exists.
  for (const link of screen.getAllByRole('link')) {
    expect(link.getAttribute('href')).toMatch(/^(\/|\/status|\/dev\/auth\?.*)$/);
  }

  vi.useFakeTimers();
  const before = JSON.stringify({ ...localStorage, ...sessionStorage });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'a@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  screen.getByRole('button', { name: 'Signing in…' });
  act(() => {
    vi.advanceTimersByTime(2_000);
  });
  screen.getByRole('button', { name: 'Signed in' });
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).toBe(before);
  expect(router.state.location.search).toBe('?state=try');
});

test('every state of the registration works without requests and stores nothing', async () => {
  const fetch = mockFetch(() => {
    throw new Error('The preview must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  const { REGISTER_STATES } = await import('./register-preview');
  const router = createMemoryRouter(routes, { initialEntries: ['/dev/auth?state=register'] });
  render(<App router={router} />);
  await screen.findByRole('heading', { name: 'Create your account' }, { timeout: 10_000 });
  const before = JSON.stringify({ ...localStorage, ...sessionStorage });
  vi.useFakeTimers();
  for (const [state, { isAccepted }] of Object.entries(REGISTER_STATES)) {
    await act(() => router.navigate(`/dev/auth?state=${state}`));
    act(() => {
      vi.advanceTimersByTime(10);
    });
    screen.getByRole('heading', {
      level: 1,
      name: isAccepted ? 'Check your email' : 'Create your account',
    });
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href'), state).toMatch(/^(\/|\/status|\/dev\/auth\?.*)$/);
    }
  }
  await act(() => router.navigate('/dev/auth?state=register-filled'));
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  screen.getByRole('button', { name: 'Sending…' });
  act(() => {
    vi.advanceTimersByTime(2_000);
  });
  screen.getByRole('heading', { name: 'Check your email' });
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).toBe(before);
});

test('every state of the verification works without requests and stores nothing', async () => {
  const fetch = mockFetch(() => {
    throw new Error('The preview must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  const { VERIFY_STATES } = await import('./verify-preview');
  const router = createMemoryRouter(routes, { initialEntries: ['/dev/auth?state=verify'] });
  render(<App router={router} />);
  await screen.findByRole('heading', { name: 'Verify your email address' }, { timeout: 10_000 });
  const before = JSON.stringify({ ...localStorage, ...sessionStorage });
  vi.useFakeTimers();
  const titles = {
    ready: 'Verify your email address',
    pending: 'Verify your email address',
    done: 'Email verified',
    invalid: 'This link doesn’t work',
    missing: 'Open the link in your email',
  };
  for (const [state, { status }] of Object.entries(VERIFY_STATES)) {
    await act(() => router.navigate(`/dev/auth?state=${state}`));
    screen.getByRole('heading', { level: 1, name: titles[status] });
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href'), state).toMatch(/^(\/|\/status|\/dev\/auth\?.*)$/);
    }
  }
  await act(() => router.navigate('/dev/auth?state=verify'));
  fireEvent.click(screen.getByRole('button', { name: 'Verify email address' }));
  screen.getByRole('button', { name: 'Verifying…' });
  act(() => {
    vi.advanceTimersByTime(2_000);
  });
  screen.getByRole('heading', { name: 'Email verified' });
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).toBe(before);
});

test('every state of the recovery works without requests and stores nothing', async () => {
  const fetch = mockFetch(() => {
    throw new Error('The preview must not send requests');
  });
  const { routes } = await import('@/app/router/routes');
  const { App } = await import('@/app/app');
  const { RECOVERY_STATES } = await import('./recovery-preview');
  const router = createMemoryRouter(routes, { initialEntries: ['/dev/auth?state=forgot'] });
  render(<App router={router} />);
  await screen.findByRole('heading', { name: 'Forgot your password?' }, { timeout: 10_000 });
  const before = JSON.stringify({ ...localStorage, ...sessionStorage });
  vi.useFakeTimers();
  const titles = {
    forgot: 'Forgot your password?',
    sent: 'Check your email',
    ready: 'Reset your password',
    pending: 'Reset your password',
    done: 'Password updated',
    invalid: 'This link doesn’t work',
    missing: 'Open the link in your email',
  };
  const wait = () =>
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
  for (const [state, { page }] of Object.entries(RECOVERY_STATES)) {
    await act(() => router.navigate(`/dev/auth?state=${state}`));
    wait();
    screen.getByRole('heading', { level: 1, name: titles[page] });
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href'), state).toMatch(/^(\/|\/status|\/dev\/auth\?.*)$/);
    }
  }
  await act(() => router.navigate('/dev/auth?state=reset-filled'));
  fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  screen.getByRole('button', { name: 'Resetting…' });
  wait();
  screen.getByRole('heading', { name: titles.done });
  await act(() => router.navigate('/dev/auth?state=forgot'));
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'a@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  wait();
  screen.getByRole('heading', { name: titles.sent });
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).toBe(before);
});
