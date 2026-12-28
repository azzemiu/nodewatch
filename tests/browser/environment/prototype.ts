import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

/** Starts a development server for one run. One that is already open is neither used nor changed. */
export default async function setup() {
  const root = fileURLToPath(new URL('../../../apps/web', import.meta.url));
  const cacheDir = await mkdtemp(join(tmpdir(), 'nodewatch-prototype-'));
  const server = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    cacheDir,
    logLevel: 'error',
    server: { port: 5183, strictPort: false, watch: null, hmr: false },
  });
  await server.listen();
  const address = server.resolvedUrls?.local[0];
  if (!address) throw new Error('The development server has no address');
  process.env['PROTOTYPE_URL'] = address;
  return async () => {
    await server.close();
    await rm(cacheDir, { recursive: true, force: true });
  };
}
