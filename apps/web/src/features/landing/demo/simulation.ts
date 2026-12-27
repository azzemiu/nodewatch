import { type Stage } from './scenario';

/**
 * The incident workflow as a state machine. Nodewatch acts on its own in the phases
 * "detecting" and "recovering". In the two "awaiting" phases, only the visitor can continue.
 * Events that are not valid in the current phase change nothing.
 */
export type Phase =
  | 'ready'
  | 'detecting'
  | 'awaiting-acknowledgement'
  | 'recovering'
  | 'awaiting-resolution'
  | 'resolved';

export interface Simulation {
  phase: Phase;
  stage: Stage;
}

export type SimulationEvent =
  /** `from` is the stage that set the timer. A late timer therefore has no effect. */
  | { type: 'advance'; from: Stage }
  | { type: 'start' }
  | { type: 'acknowledge' }
  | { type: 'resolve' }
  | { type: 'reset' };

export const READY: Simulation = { phase: 'ready', stage: 'successful-check' };

/**
 * The automatic parts: how long a stage lasts, in milliseconds, and what follows it. Each is
 * long enough to arrive and to be read. The last one of a part changes only the phase, so a
 * decision is offered once its reason can be seen.
 */
const NEXT: Partial<Record<Stage, Simulation & { delay: number }>> = {
  'successful-check': { delay: 700, phase: 'detecting', stage: 'first-failure' },
  'first-failure': { delay: 1250, phase: 'detecting', stage: 'second-failure' },
  'second-failure': { delay: 1250, phase: 'detecting', stage: 'down' },
  down: { delay: 1250, phase: 'detecting', stage: 'incident' },
  incident: { delay: 900, phase: 'detecting', stage: 'task' },
  task: { delay: 900, phase: 'awaiting-acknowledgement', stage: 'task' },
  acknowledged: { delay: 1300, phase: 'recovering', stage: 'working' },
  working: { delay: 1750, phase: 'recovering', stage: 'first-success' },
  'first-success': { delay: 1250, phase: 'recovering', stage: 'recovered' },
  recovered: { delay: 900, phase: 'awaiting-resolution', stage: 'recovered' },
};

const isAutomatic = ({ phase }: Simulation) => phase === 'detecting' || phase === 'recovering';

/** Time until the next automatic step, or undefined while nothing happens by itself. */
export function delayOf(state: Simulation): number | undefined {
  return isAutomatic(state) ? NEXT[state.stage]?.delay : undefined;
}

export function transition(state: Simulation, event: SimulationEvent): Simulation {
  switch (event.type) {
    case 'start':
      return state.phase === 'ready' || state.phase === 'resolved'
        ? { phase: 'detecting', stage: READY.stage }
        : state;
    case 'advance': {
      const next = NEXT[state.stage];
      if (!next || !isAutomatic(state) || event.from !== state.stage) return state;
      return { phase: next.phase, stage: next.stage };
    }
    case 'acknowledge':
      return state.phase === 'awaiting-acknowledgement'
        ? { phase: 'recovering', stage: 'acknowledged' }
        : state;
    case 'resolve':
      return state.phase === 'awaiting-resolution'
        ? { phase: 'resolved', stage: 'resolved' }
        : state;
    case 'reset':
      return READY;
  }
}

/** Skips the automatic steps, for visitors who asked for less motion. */
export function settle(state: Simulation): Simulation {
  let current = state;
  while (isAutomatic(current)) {
    current = transition(current, { type: 'advance', from: current.stage });
  }
  return current;
}
