import type { UnassignedWork } from '@nodewatch/shared';

const count = (number: number, one: string, many: string) =>
  number === 0 ? undefined : `${number} ${number === 1 ? one : many}`;

/** What has nobody now, for the message after a change. Undefined when there is nothing. */
export function describeWork(work: UnassignedWork | null | undefined): string | undefined {
  if (!work) return undefined;
  const parts = [
    count(work.unassignedTasks, 'task', 'tasks'),
    count(work.assetsWithoutOwner, 'asset', 'assets'),
  ].filter((part) => part !== undefined);
  if (parts.length === 0) return undefined;
  const isOne = work.unassignedTasks + work.assetsWithoutOwner === 1;
  return `${parts.join(' and ')} ${isOne ? 'has' : 'have'} nobody responsible now.`;
}
