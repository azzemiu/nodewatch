import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { expect, test } from 'vitest';
import { useFocusOnNavigation } from './use-focus-on-navigation';

function Layout() {
  const main = useFocusOnNavigation();
  return (
    <main ref={main} tabIndex={-1}>
      <Outlet />
    </main>
  );
}

test('has moved the focus before the page can be used', async () => {
  let onArrival: Element | null = null;
  function Page() {
    // Effects of children run first, so a later move of the focus would not be visible here.
    useEffect(() => {
      onArrival = document.activeElement;
      document.querySelector('input')?.focus();
    }, []);
    return <input />;
  }
  const router = createMemoryRouter([
    { path: '/', element: <p>Start</p> },
    { element: <Layout />, children: [{ path: '/form', element: <Page /> }] },
  ]);
  render(<RouterProvider router={router} />);
  await act(() => router.navigate('/form'));
  expect(onArrival).toBe(screen.getByRole('main'));
  // Whoever starts typing at once keeps the field.
  expect(document.activeElement).toBe(screen.getByRole('textbox'));
});

test('leaves the focus alone when the application opens', () => {
  const routes = [{ element: <Layout />, children: [{ path: '/', element: <p>Start</p> }] }];
  render(<RouterProvider router={createMemoryRouter(routes)} />);
  expect(document.activeElement).toBe(document.body);
});
