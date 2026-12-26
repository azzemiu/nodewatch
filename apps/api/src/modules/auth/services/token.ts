import { createHash, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32;

/** Returns 256 random bits as 43 characters that are safe in URLs and cookies. */
export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** A fast hash is enough, because the tokens are random and cannot be guessed. */
export function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
