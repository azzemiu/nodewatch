import type { DatabaseTransaction } from './client.js';

/**
 * Takes the next inventory numbers of a workspace and returns the first of them. Several at once are
 * for an import.
 *
 * The row of the counter stays locked until the transaction ends. So everybody who creates assets in
 * the same workspace waits, and nobody in others. Two things follow:
 *
 * - Take the numbers after everything else that can wait or fail.
 * - Count the assets afterwards to check the limit of the workspace. Nobody can add one meanwhile.
 *
 * A transaction that fails gives its numbers back. Nothing else leaves a gap or repeats a number.
 */
export async function reserveInventoryNumbers(
  tx: DatabaseTransaction,
  workspaceId: string,
  count = 1,
): Promise<number> {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('count must be at least 1');
  const [row] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "WorkspaceCounter" AS c ("workspaceId", "lastInventoryNumber")
    VALUES (${workspaceId}::uuid, ${count}::int)
    ON CONFLICT ("workspaceId")
      DO UPDATE SET "lastInventoryNumber" = c."lastInventoryNumber" + EXCLUDED."lastInventoryNumber"
    RETURNING "lastInventoryNumber" AS last`;
  if (!row) throw new Error('The counter returned no number');
  return row.last - count + 1;
}

/**
 * Waits until nobody else changes locations, tags or relationships of the workspace, and keeps the
 * others waiting until the transaction ends. Take it before reading what a decision depends on, such
 * as the number of tags, and before locking any asset. The triggers against circles take the same
 * lock, so that they also protect code that forgets it.
 */
export async function lockWorkspaceStructure(
  tx: DatabaseTransaction,
  workspaceId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT lock_workspace_structure(${workspaceId}::uuid)`;
}
