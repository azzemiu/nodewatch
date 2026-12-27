import { randomBytes } from 'node:crypto';

/** Everything in this worker that must not appear in logs, messages or reports. */
const secrets = new Set<string>();

export function keepSecret(value: string): string {
  secrets.add(value);
  return value;
}

/** Fits the rules of the API and exists only in the database of this run. */
export const inventPassword = (): string =>
  keepSecret(`invented ${randomBytes(12).toString('hex')}`);

export const containsSecret = (text: string): boolean =>
  [...secrets].some((secret) => text.includes(secret));

export function hideSecrets(text: string): string {
  let hidden = text.replace(/token=[\w-]+/g, 'token=<hidden>');
  for (const secret of secrets) hidden = hidden.replaceAll(secret, '<hidden>');
  return hidden;
}
