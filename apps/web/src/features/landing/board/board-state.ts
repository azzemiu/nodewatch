import { LENA, MIRA, type Person, SAM, scenarioAt, type Task, TASK_STATES } from '../demo/scenario';

export type Role = 'Admin' | 'Member' | 'Viewer';
export const TEAM: readonly { person: Person; role: Role }[] = [
  { person: MIRA, role: 'Admin' },
  { person: SAM, role: 'Member' },
  { person: LENA, role: 'Viewer' },
];

export interface Board {
  tasks: readonly Task[];
  /** The latest change in one sentence. */
  news: string;
}
export const FIRST_BOARD: Board = { tasks: scenarioAt('task').tasks, news: '' };

export type Action = 'Take it' | 'Take over' | 'Start' | 'Finish';

/** What a person may do with a task. Viewers can only read, as in docs/workspaces.md. */
export function actionFor(task: Task, person: Person): Action | undefined {
  const role = TEAM.find((member) => member.person === person)?.role;
  if (role === 'Viewer' || role === undefined || task.state === 'Done') return undefined;
  if (!task.assignee) return 'Take it';
  if (task.assignee !== person) return 'Take over';
  if (task.state === 'To do') return 'Start';
  // It is done when its incident is resolved, and not before.
  return task.isIncidentTask ? undefined : 'Finish';
}

/** Does what the person may do with the task, or nothing. */
export function act(board: Board, title: string, person: Person): Board {
  const task = board.tasks.find((other) => other.title === title);
  const action = task && actionFor(task, person);
  if (!task || !action) return board;
  const first = person.name.split(' ')[0];
  const change: Partial<Task> =
    action === 'Start' || action === 'Finish'
      ? { state: TASK_STATES[TASK_STATES.indexOf(task.state) + 1]! }
      : { assignee: person };
  const news = {
    'Take it': `${first} is now responsible for “${title}”.`,
    'Take over': `${first} took over “${title}” from ${task.assignee?.name.split(' ')[0] ?? 'nobody'}.`,
    Start: task.isIncidentTask
      ? `${first} started “${title}”. That also acknowledged the incident.`
      : `${first} started “${title}”.`,
    Finish: `${first} finished “${title}”.`,
  }[action];
  return {
    tasks: board.tasks.map((other) => (other === task ? { ...task, ...change } : other)),
    news,
  };
}
