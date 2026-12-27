import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { CheckStrip } from './check-strip';
import { PageHeader } from './headers';
import { EmptyState, ErrorState, LoadingState } from './states';
import { StatusBadge, StatusIndicator, STATUSES } from './status';

test.each([StatusBadge, StatusIndicator])('statuses differ in text and shape', (Component) => {
  const { container } = render(
    STATUSES.map((status) => <Component key={status} status={status} />),
  );
  const items = [...container.children];
  expect(items.map((item) => item.textContent)).toEqual([
    'Operational',
    'Warning',
    'Critical',
    'Maintenance',
    'Offline',
    'Unknown',
  ]);
  const icons = items.map((item) => item.querySelector('svg'));
  expect(new Set(icons.map((icon) => icon?.innerHTML)).size).toBe(6);
  // The text says it already, so screen readers must not read the icon.
  expect(icons.every((icon) => icon?.getAttribute('aria-hidden') === 'true')).toBe(true);
});

test('a status can have a more precise text', () => {
  render(<StatusIndicator status="operational">Connected</StatusIndicator>);
  screen.getByText('Connected');
  expect(screen.queryByText('Operational')).toBeNull();
});

test('loading and errors are announced, an empty list is not', () => {
  render(
    <>
      <LoadingState>Loading hosts…</LoadingState>
      <ErrorState>Check your connection.</ErrorState>
      <EmptyState title="No hosts" />
    </>,
  );
  expect(screen.getByRole('status').textContent).toBe('Loading hosts…');
  expect(screen.getByRole('alert').textContent).toContain('Check your connection.');
  expect(screen.getByText('No hosts').closest('[role]')).toBeNull();
});

test('an error offers to try again only if that is possible', () => {
  const onRetry = vi.fn();
  const { rerender } = render(<ErrorState />);
  expect(screen.queryByRole('button')).toBeNull();

  rerender(<ErrorState onRetry={onRetry} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  rerender(<ErrorState onRetry={onRetry} isRetrying />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

test('the page header contains the main heading', () => {
  render(<PageHeader title="Hosts" description="All hosts" actions={<button>Add</button>} />);
  screen.getByRole('heading', { level: 1, name: 'Hosts' });
  screen.getByRole('button', { name: 'Add' });
});

test('a check strip tells outcomes apart by shape and describes them', () => {
  const outcomes = ['missing', 'success', 'success', 'failure'] as const;
  render(<CheckStrip checks={outcomes.map((outcome, id) => ({ id: String(id), outcome }))} />);
  const strip = screen.getByRole('img', {
    name: 'Successful checks: 2, failed: 1, without a result: 1',
  });
  expect([...strip.children].map((mark) => mark.getAttribute('data-outcome'))).toEqual(outcomes);
  // Only the failed check has a cross.
  expect([...strip.children].map((mark) => mark.querySelectorAll('svg').length)).toEqual([
    0, 0, 0, 1,
  ]);
});
