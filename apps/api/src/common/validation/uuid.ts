import { isUUID } from 'class-validator';

/**
 * Returns the form that PostgreSQL uses, or undefined when the value is no UUID. The database
 * ignores the case of a UUID, but comparisons and counters of the application do not. Use it for
 * every ID from a client that is compared with another one or stored.
 */
export function parseUuid(value: unknown): string | undefined {
  return isUUID(value) ? (value as string).toLowerCase() : undefined;
}
