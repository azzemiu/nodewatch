import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/**
 * Waits for the main heading of a large page. A query by role reads the whole page each time,
 * which can take longer than it waits, when the computer is busy.
 */
export async function findTitle(name: string): Promise<void> {
  await waitFor(() => {
    const titles = [...document.querySelectorAll('h1')];
    expect(titles.map(({ textContent }) => textContent)).toEqual([name]);
  });
}
