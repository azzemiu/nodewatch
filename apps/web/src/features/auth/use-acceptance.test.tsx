import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useLayoutEffect, useRef, useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { expect, test } from 'vitest';
import { useKeepAcceptance } from './use-acceptance';

const ACCEPTED_AT = 1_000;

/** A page with a form and a link to a page that is still loading. */
function open({ clicksAtOnce = false } = {}) {
  let finish!: () => void;
  const page = new Promise<{ Component: () => string }>((resolve) => {
    finish = () => resolve({ Component: () => 'Next page' });
  });
  function Page() {
    const [acceptedAt, setAcceptedAt] = useState<number>();
    const link = useRef<HTMLAnchorElement>(null);
    useKeepAcceptance(acceptedAt);
    // The earliest moment at which somebody can click.
    useLayoutEffect(() => {
      if (clicksAtOnce && acceptedAt !== undefined) link.current?.click();
    }, [acceptedAt]);
    return (
      <>
        <button onClick={() => setAcceptedAt(ACCEPTED_AT)}>Accept</button>
        <Link ref={link} to="/next">
          Leave
        </Link>
      </>
    );
  }
  const router = createMemoryRouter(
    [
      { path: '/', Component: Page },
      { path: '/next', lazy: () => page },
    ],
    { initialEntries: ['/?returnTo=%2Fapp'] },
  );
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  const finishLoading = () =>
    act(async () => {
      finish();
      await page;
    });
  return { router, finishLoading };
}

test('the result is kept in the same entry with the same address', () => {
  const { router } = open();
  fireEvent.click(screen.getByText('Accept'));
  expect(router.state.location).toMatchObject({
    pathname: '/',
    search: '?returnTo=%2Fapp',
    state: { acceptedAt: ACCEPTED_AT },
  });
  expect(router.state.historyAction).toBe('REPLACE');
});

test('a click right after the result leads on', async () => {
  const { router, finishLoading } = open({ clicksAtOnce: true });
  fireEvent.click(screen.getByText('Accept'));
  await finishLoading();
  await screen.findByText('Next page');
  expect(router.state.location.pathname).toBe('/next');
});

test('a result does not bring back somebody who is leaving', async () => {
  const { router, finishLoading } = open();
  fireEvent.click(screen.getByText('Leave'));
  fireEvent.click(screen.getByText('Accept'));
  await finishLoading();
  await screen.findByText('Next page');
  expect(router.state.location.pathname).toBe('/next');
});
