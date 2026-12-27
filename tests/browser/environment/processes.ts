import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));

const run = promisify(execFile);

export async function docker(...args: string[]): Promise<string> {
  return (await run('docker', args)).stdout.trim();
}

/** A port that is free now, so that nothing else on this machine has to stop. */
export async function findFreePort(): Promise<number> {
  const server = createServer().listen(0, 'localhost');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

/** `check` ends the waiting early by throwing, for example when a process has stopped. */
export async function waitUntilAnswers(
  url: string,
  check: () => void = () => undefined,
): Promise<void> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    check();
    const isReady = await fetch(url).then(
      ({ ok }) => ok,
      () => false,
    );
    if (isReady) return;
    if (Date.now() > deadline) throw new Error(`No answer from ${url}`);
    await delay(200);
  }
}
