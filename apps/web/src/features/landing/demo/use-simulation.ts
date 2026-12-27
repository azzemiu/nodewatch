import { useEffect, useMemo, useReducer } from 'react';
import {
  delayOf,
  READY,
  settle,
  type Simulation,
  type SimulationEvent,
  transition,
} from './simulation';
import { useReducedMotion } from './use-reduced-motion';

type Event = SimulationEvent | { type: 'restart' };

/**
 * Runs the incident workflow. It has one timer at most and pauses while it is not visible.
 * It starts by itself once, `startsAfter` milliseconds after it became visible, unless the
 * visitor was faster or asked for less motion.
 */
export function useSimulation(isVisible: boolean, startsAfter: number) {
  const isReduced = useReducedMotion();
  const read = (state: Simulation) => (isReduced ? settle(state) : state);
  const [{ isUntouched, stored }, dispatch] = useReducer(
    (before: { isUntouched: boolean; stored: Simulation }, event: Event) => {
      const state = event.type === 'restart' ? READY : read(before.stored);
      return {
        isUntouched: false,
        stored: transition(state, event.type === 'restart' ? { type: 'start' } : event),
      };
    },
    { isUntouched: true, stored: READY },
  );
  const state = read(stored);
  const { stage } = state;
  const isWaitingToStart = isUntouched && !isReduced;
  const delay = isWaitingToStart ? startsAfter : delayOf(state);

  useEffect(() => {
    if (!isVisible || delay === undefined) return;
    const timer = setTimeout(
      () => dispatch(isWaitingToStart ? { type: 'start' } : { type: 'advance', from: stage }),
      delay,
    );
    return () => clearTimeout(timer);
  }, [isVisible, delay, stage, isWaitingToStart]);

  const actions = useMemo(
    () => ({
      start: () => dispatch({ type: 'start' }),
      restart: () => dispatch({ type: 'restart' }),
      acknowledge: () => dispatch({ type: 'acknowledge' }),
      resolve: () => dispatch({ type: 'resolve' }),
      reset: () => dispatch({ type: 'reset' }),
    }),
    [],
  );
  return { ...state, ...actions };
}
