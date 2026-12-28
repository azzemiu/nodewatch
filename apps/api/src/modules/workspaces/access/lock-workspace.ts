import type { DatabaseTransaction } from '@nodewatch/db';

/**
 * Makes other changes of the workspace wait until the transaction ends. Work on tasks and assets
 * continues. A statement of its own, because a query that waits for a lock sees the old state.
 */
export async function lockWorkspace(workspaceId: string, tx: DatabaseTransaction): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM "Workspace" WHERE id = ${workspaceId}::uuid FOR NO KEY UPDATE`;
}
