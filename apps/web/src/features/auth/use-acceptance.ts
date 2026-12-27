import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigation } from 'react-router';

/**
 * The result of a form takes its place in the history, so that it survives a reload and nobody
 * returns to the filled form. `main.tsx` removes it when the address is opened again. Only the
 * time is kept. Never add personal data.
 */
export function useAcceptedAt(): number | undefined {
  const { state } = useLocation() as { state: unknown };
  if (typeof state !== 'object' || state === null || !('acceptedAt' in state)) return undefined;
  return typeof state.acceptedAt === 'number' ? state.acceptedAt : undefined;
}

/**
 * Before the result is visible, so that a click on it comes later. A new navigation cancels one
 * that is still loading, so this waits while somebody is leaving the page.
 */
export function useKeepAcceptance(acceptedAt: number | undefined): void {
  const navigate = useNavigate();
  const { search } = useLocation();
  const isLeaving = useNavigation().state !== 'idle';
  const kept = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (acceptedAt === undefined || isLeaving || kept.current === acceptedAt) return;
    kept.current = acceptedAt;
    void navigate({ search }, { replace: true, state: { acceptedAt } });
  }, [acceptedAt, isLeaving, navigate, search]);
}
