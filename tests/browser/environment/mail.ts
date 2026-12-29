import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { docker, REPOSITORY, waitUntilAnswers } from './processes.js';

/** Addresses of tests. The mail server rejects all others, as with a mistyped address. */
const ACCEPTED = String.raw`@example\.test$`;

/**
 * Starts a Mailpit container of its own, so that the inbox of the developer stays as it is.
 * It relays nothing, and its messages disappear with it.
 */
export async function startMail(
  onCleanUp: (cleanUp: () => Promise<void>) => void,
): Promise<{ smtpPort: number; url: string }> {
  const compose = await readFile(join(REPOSITORY, 'compose.yaml'), 'utf8');
  const image = /image: (axllent\/mailpit:\S+)/.exec(compose)?.[1];
  if (!image) throw new Error('compose.yaml must name a Mailpit image');

  const name = `nodewatch-test-mail-${randomBytes(4).toString('hex')}`;
  await docker(
    ...['run', '--detach', '--rm', '--name', name, '--env', 'MP_DISABLE_VERSION_CHECK=true'],
    ...['--env', `MP_SMTP_ALLOWED_RECIPIENTS=${ACCEPTED}`],
    ...['--publish', '127.0.0.1::1025', '--publish', '127.0.0.1::8025', image],
  );
  onCleanUp(async () => {
    await docker('stop', name);
  });

  const portOf = async (port: number) =>
    Number((await docker('port', name, `${port}/tcp`)).split(':').at(-1));
  const url = `http://127.0.0.1:${await portOf(8025)}`;
  await waitUntilAnswers(`${url}/readyz`);
  return { smtpPort: await portOf(1025), url };
}
