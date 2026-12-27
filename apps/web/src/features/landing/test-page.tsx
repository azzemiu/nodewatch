import { act, render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { App } from '@/app/app';
import { routes } from '@/app/router/routes';
import { findTitle } from '@/test/find-title';
import { mockFetch } from '@/test/mock-api';

const HEADLINE = 'Know it’s down. Know who’s on it.';

/** Fails every test of the file that causes a request. */
export function watchRequests() {
  const fetch = vi.fn();
  // Compiling the page can take longer than a query waits, when the computer is busy.
  beforeAll(() => import('@/pages/landing-page'));
  beforeEach(() => {
    fetch.mockClear();
    mockFetch(() => {
      fetch();
      throw new Error('The landing page must not send requests');
    });
    // jsdom has no layout, so it lacks this function.
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(() => expect(fetch).not.toHaveBeenCalled());
  return fetch;
}

/** Opens the page with the clock stopped. */
export async function openLandingPage() {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  // Waits for the first render, which takes long when the computer is busy.
  const view = await act(() => Promise.resolve(render(<App router={router} />)));
  await findTitle(HEADLINE);
  // The elements can appear before the effects have run, which set the title and the observer.
  await act(async () => {});
  vi.useFakeTimers();
  return view;
}

/** In small steps, because each stage sets the timer of the next one only after rendering. */
export function advance(ms: number) {
  for (let time = 0; time < ms; time += 100) {
    act(() => {
      vi.advanceTimersByTime(100);
    });
  }
}
