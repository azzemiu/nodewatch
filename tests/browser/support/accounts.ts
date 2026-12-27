import { randomBytes } from 'node:crypto';
import { readAddress } from '../environment/addresses.js';
import { inventPassword } from './secrets.js';

export interface Account {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

/** Somebody who has not registered yet. The address is unique, and `.test` never receives mail. */
export function inventPerson(firstName: string): Account {
  const id = randomBytes(5).toString('hex');
  return {
    firstName,
    lastName: 'Example',
    email: `${firstName.toLowerCase()}-${id}@example.test`,
    password: inventPassword(),
  };
}

/** Registers without the form, for tests about something else. */
export async function createAccount(firstName: string): Promise<Account> {
  const account = inventPerson(firstName);
  const response = await fetch(`${readAddress('api')}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(account),
  });
  if (response.status !== 202) throw new Error(`Registration answered ${response.status}`);
  return account;
}
