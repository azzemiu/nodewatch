/** Where the environment of this run listens. `setup.ts` sets the addresses for the tests. */
const NAMES = {
  web: 'NODEWATCH_E2E_WEB_URL',
  api: 'NODEWATCH_E2E_API_URL',
  mail: 'NODEWATCH_E2E_MAIL_URL',
  /** Contains the password of a database that exists only for this run. */
  database: 'NODEWATCH_E2E_DATABASE_URL',
} as const;

export type Addresses = Record<keyof typeof NAMES, string>;

export function publishAddresses(addresses: Addresses): void {
  process.env[NAMES.web] = addresses.web;
  process.env[NAMES.api] = addresses.api;
  process.env[NAMES.mail] = addresses.mail;
  process.env[NAMES.database] = addresses.database;
}

export function readAddress(of: keyof Addresses): string {
  const address = process.env[NAMES[of]];
  if (!address) throw new Error('The test environment is not running');
  return address;
}
