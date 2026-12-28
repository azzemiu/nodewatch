import { HttpStatus } from '@nestjs/common';
import { ApiException } from './errors/api-exception.js';

/** Describes the last row of a page by its sort values. The reader has seen all of them. */
export function encodeCursor(position: string[]): string {
  return Buffer.from(JSON.stringify(position)).toString('base64url');
}

/**
 * @param isValid Checks the number and the format of the values, which come from the client.
 * @throws {ApiException} when this API has not written the cursor.
 */
export function decodeCursor<Position extends string[]>(
  cursor: string,
  isValid: (position: string[]) => boolean,
): Position {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    if (
      Array.isArray(value) &&
      value.every((part) => typeof part === 'string' && !part.includes('\0')) &&
      isValid(value as string[])
    ) {
      return value as Position;
    }
  } catch {
    // Not written by this API.
  }
  throw new ApiException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Invalid request data', [
    { field: 'cursor', messages: ['cursor must be the nextCursor of a previous response'] },
  ]);
}
