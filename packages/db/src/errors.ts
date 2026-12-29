import { Prisma } from './generated/prisma/client.js';

/**
 * Authentication, reachability, timeout, missing database, closed connection, busy pool, and
 * transactions that could not start or finish in time.
 */
const UNAVAILABLE_PRISMA_CODES = new Set([
  'P1000',
  'P1001',
  'P1002',
  'P1003',
  'P1008',
  'P1017',
  'P2024',
  'P2028',
]);

const UNAVAILABLE_KINDS = new Set([
  'AuthenticationFailed',
  'ConnectionClosed',
  'DatabaseDoesNotExist',
  'DatabaseNotReachable',
  'SocketTimeout',
  'TooManyConnections',
]);

/** Connection exceptions, too many connections, and server shutdown or startup. */
const UNAVAILABLE_SQLSTATE = /^(08...|53300|57P0[123])$/;

/** Serialization failure and deadlock. */
const CONFLICT_SQLSTATE = /^(40001|40P01)$/;

/** The pg driver reports these as plain errors without a code. */
const UNAVAILABLE_MESSAGES = [
  'Connection terminated',
  'timeout exceeded when trying to connect',
  'Query read timeout',
  'Client has encountered a connection error',
];

function driverCause(error: Prisma.PrismaClientKnownRequestError) {
  const adapterError = error.meta?.['driverAdapterError'];
  if (!(adapterError instanceof Error)) return {};
  return (adapterError.cause ?? {}) as {
    kind?: string;
    originalCode?: string;
    constraint?: { index?: string };
  };
}

/** Whether a query failed because PostgreSQL could not be used, not because of the query. */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const { kind = '', originalCode = '' } = driverCause(error);
    return (
      UNAVAILABLE_PRISMA_CODES.has(error.code) ||
      UNAVAILABLE_KINDS.has(kind) ||
      UNAVAILABLE_SQLSTATE.test(originalCode)
    );
  }
  return (
    error instanceof Error && UNAVAILABLE_MESSAGES.some((text) => error.message.startsWith(text))
  );
}

/**
 * Whether PostgreSQL ended a transaction because it collided with another one. Nothing of it was
 * saved, so the whole transaction can be repeated.
 */
export function isTransactionConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2034' || CONFLICT_SQLSTATE.test(driverCause(error).originalCode ?? ''))
  );
}

/**
 * Whether a write failed because a row with the same unique values exists. A table can have several
 * unique indexes that mean different things, so name the one that you want to explain.
 */
export function isUniqueViolation(error: unknown, index?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  return index === undefined || driverCause(error).constraint?.index === index;
}
