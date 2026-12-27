import { expect, test } from 'vitest';
import { LENA, MIRA, SAM } from '../demo/scenario';
import { act, actionFor, FIRST_BOARD } from './board-state';

const RESTORE = 'Restore Customer portal';
const SWITCH = 'Replace the office switch';
const find = (board: typeof FIRST_BOARD, title: string) =>
  board.tasks.find((task) => task.title === title)!;

test('viewers can do nothing, and nobody can assign work to them', () => {
  for (const task of FIRST_BOARD.tasks) {
    expect(actionFor(task, LENA)).toBeUndefined();
    expect(act(FIRST_BOARD, task.title, LENA)).toBe(FIRST_BOARD);
  }
});

test('a task without an assignee is taken, started and finished', () => {
  let board = FIRST_BOARD;
  const steps = [];
  while (actionFor(find(board, SWITCH), MIRA)) {
    steps.push(actionFor(find(board, SWITCH), MIRA));
    board = act(board, SWITCH, MIRA);
  }
  expect(steps).toEqual(['Take it', 'Start', 'Finish']);
  expect(find(board, SWITCH)).toMatchObject({ state: 'Done', assignee: MIRA });
  expect(act(board, SWITCH, SAM)).toBe(board);
});

test('members and admins can take over the work of each other', () => {
  const board = act(FIRST_BOARD, RESTORE, MIRA);
  expect(find(board, RESTORE)).toMatchObject({ state: 'To do', assignee: MIRA });
  expect(board.news).toBe('Mira took over “Restore Customer portal” from Sam.');
});

test('starting the incident task acknowledges the incident, but does not resolve it', () => {
  const board = act(FIRST_BOARD, RESTORE, SAM);
  expect(find(board, RESTORE).state).toBe('In progress');
  expect(board.news).toContain('acknowledged the incident');
  expect(actionFor(find(board, RESTORE), SAM)).toBeUndefined();
});
