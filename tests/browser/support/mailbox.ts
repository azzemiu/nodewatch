import { expect } from '@playwright/test';
import { readAddress } from '../environment/addresses.js';
import { keepSecret } from './secrets.js';

interface Message {
  ID: string;
  Subject: string;
  Created: string;
}

/** The part of the address and of the subject that tell the emails with links apart. */
const LINKS = {
  'verify-email': 'Verify your',
  'reset-password': 'Reset your',
  invite: 'You are invited',
  // Leads to the same page as the first verification.
  'confirm-email': 'Confirm your',
} as const;
type LinkKind = keyof typeof LINKS;

async function read<T>(path: string): Promise<T> {
  const response = await fetch(`${readAddress('mail')}/api/v1${path}`);
  if (!response.ok) throw new Error(`The mail server answered ${response.status}`);
  return (await response.json()) as T;
}

/** The messages with one kind of link, the newest first. */
async function list(address: string, kind: LinkKind): Promise<Message[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const { messages } = await read<{ messages: Message[] }>(`/search?query=${query}`);
  return messages.filter(({ Subject }) => Subject.startsWith(LINKS[kind]));
}

/** Waits until exactly this many messages have arrived, and returns the link in the newest one. */
export async function receiveLink(address: string, kind: LinkKind, count = 1): Promise<string> {
  await expect
    .poll(async () => (await list(address, kind)).length, { message: `emails (${kind})` })
    .toBe(count);
  const [newest] = await list(address, kind);
  const { Text } = await read<{ Text: string }>(`/message/${newest?.ID}`);
  const link = new URL(/https?:\S+\?token=\S+/.exec(Text)?.[0] ?? '');
  keepSecret(link.searchParams.get('token') ?? '');
  // The API builds the address, and the web application must have the page.
  expect(link.origin + link.pathname).toBe(
    `${readAddress('web')}/${kind === 'confirm-email' ? 'verify-email' : kind}`,
  );
  return link.href;
}

export const countEmails = async (address: string, kind: LinkKind): Promise<number> =>
  (await list(address, kind)).length;

/** The API silently ignores a request that follows the last message of the same kind too soon. */
export async function waitForCooldown(address: string, kind: LinkKind): Promise<void> {
  const [newest] = await list(address, kind);
  const end = Date.parse(newest?.Created ?? '') + 1_500;
  await expect.poll(() => Date.now(), { message: 'end of the pause' }).toBeGreaterThan(end);
}
