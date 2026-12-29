import { Prisma } from './generated/prisma/client.js';

/**
 * Parts of a statement for `$queryRaw`, for queries whose conditions or order depend on the request.
 * Every value inside of `${}` becomes a parameter, so a text from a client is never read as SQL.
 */
export const sql = Prisma.sql;
export const joinSql = Prisma.join;
/** Adds nothing to a statement. */
export const NO_SQL = Prisma.empty;
export type SqlFragment = Prisma.Sql;
