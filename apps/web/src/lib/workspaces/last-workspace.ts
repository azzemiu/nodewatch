import { z } from 'zod';

const KEY = 'nodewatch-last-workspace';
const schema = z.object({ userId: z.string(), workspaceId: z.uuid() });

/*
 * Which workspace to open after signing in. Contains two IDs, and neither a name nor a role. It
 * gives no access: it is used only when the API lists the workspace.
 */

function read() {
  try {
    return schema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null')).data;
  } catch {
    return undefined;
  }
}

/** Undefined for everybody but the person who opened it. */
export function readLastWorkspace(userId: string): string | undefined {
  const last = read();
  return last?.userId === userId ? last.workspaceId : undefined;
}

export function saveLastWorkspace(userId: string, workspaceId: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, workspaceId }));
  } catch {
    // The list of workspaces opens instead.
  }
}

/** Without a workspace, forgets every one of this person. */
export function forgetLastWorkspace(userId: string, workspaceId?: string): void {
  const last = read();
  // Another tab may already belong to the next person.
  if (last?.userId !== userId) return;
  if (workspaceId !== undefined && last.workspaceId !== workspaceId) return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // It could not be read either.
  }
}
