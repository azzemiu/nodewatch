import { expect, test } from 'vitest';
import { arrivalOf } from './pace';
import {
  delayOf,
  type Phase,
  READY,
  settle,
  type Simulation,
  type SimulationEvent,
  transition,
} from './simulation';

const advance = (state: Simulation) => transition(state, { type: 'advance', from: state.stage });

const detecting = transition(READY, { type: 'start' });
const opened = settle(detecting);
const recovering = transition(opened, { type: 'acknowledge' });
const recovered = settle(recovering);
const AT: Record<Phase, Simulation> = {
  ready: READY,
  detecting,
  'awaiting-acknowledgement': opened,
  recovering,
  'awaiting-resolution': recovered,
  resolved: transition(recovered, { type: 'resolve' }),
};

test('goes through the stages in order and waits for two decisions', () => {
  const path: string[] = [];
  let state = detecting;
  const follow = () => {
    while (delayOf(state) !== undefined) {
      const before = state.stage;
      state = advance(state);
      // The last step of each part changes only the phase.
      if (state.stage !== before) path.push(state.stage);
    }
  };
  follow();
  expect(state.phase).toBe('awaiting-acknowledgement');
  state = transition(state, { type: 'acknowledge' });
  path.push('-', state.stage);
  follow();
  expect(state.phase).toBe('awaiting-resolution');
  state = transition(state, { type: 'resolve' });
  path.push('-', state.stage);
  expect(path.join(' ')).toBe(
    'first-failure second-failure down incident task - acknowledged working first-success recovered - resolved',
  );
  expect(state.phase).toBe('resolved');
  expect(delayOf(state)).toBeUndefined();
});

test('events change nothing in phases where they are not valid', () => {
  const valid: Record<Phase, SimulationEvent['type']> = {
    ready: 'start',
    detecting: 'advance',
    'awaiting-acknowledgement': 'acknowledge',
    recovering: 'advance',
    'awaiting-resolution': 'resolve',
    resolved: 'start',
  };
  for (const [phase, state] of Object.entries(AT) as [Phase, Simulation][]) {
    expect(state.phase).toBe(phase);
    for (const type of ['start', 'advance', 'acknowledge', 'resolve'] as const) {
      const event = type === 'advance' ? { type, from: state.stage } : { type };
      const hasChanged = transition(state, event) !== state;
      expect(hasChanged, `${type} while ${phase}`).toBe(valid[phase] === type);
    }
    expect(transition(state, { type: 'reset' })).toEqual(READY);
  }
});

test('a timer of an earlier stage has no effect', () => {
  const state = advance(detecting);
  expect(transition(state, { type: 'advance', from: detecting.stage })).toBe(state);
});

test('a decision is possible only after its reason was visible', () => {
  for (const [first, reason] of [
    [detecting, 'task'],
    [recovering, 'recovered'],
  ] as const) {
    let state = first;
    while (state.stage !== reason) state = advance(state);
    // The check has happened, but the line has not arrived yet, so nothing is offered.
    expect(state.phase).toBe(first.phase);
    for (const type of ['acknowledge', 'resolve'] as const) {
      expect(transition(state, { type })).toBe(state);
    }
    // The badge and the text need a moment more to appear.
    expect(delayOf(state)).toBeGreaterThanOrEqual(arrivalOf(reason) + 330);
    expect(advance(state).phase).toMatch(/^awaiting-/);
    expect(advance(state).stage).toBe(reason);
  }
});

test('each step has time to arrive and to be read, and no part takes long', () => {
  for (const first of [detecting, recovering]) {
    let total = 0;
    for (let state = first; delayOf(state) !== undefined; state = advance(state)) {
      const delay = delayOf(state) ?? 0;
      expect(delay, state.stage).toBeGreaterThan(arrivalOf(state.stage));
      total += delay;
    }
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(6_500);
  }
});
