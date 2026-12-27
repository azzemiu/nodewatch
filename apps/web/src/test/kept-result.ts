import { waitFor } from '@testing-library/react';
import type { createMemoryRouter } from 'react-router';
import { expect } from 'vitest';

/** The state that a reload would find. The page keeps it a moment after it shows the result. */
export async function keptResult(router: ReturnType<typeof createMemoryRouter>): Promise<unknown> {
  await waitFor(() =>
    expect(router.state.location.state).toEqual({ acceptedAt: expect.any(Number) as number }),
  );
  return router.state.location.state;
}
