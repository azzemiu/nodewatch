import { readFile } from 'node:fs/promises';
import { parse } from 'dotenv';

// Starts the API in watch mode. The API refuses to start without NODE_ENV, and only this command
// may choose development for it. A value from the shell or from apps/api/.env still counts, so an
// environment that was chosen on purpose is never replaced by a weaker one.
if (!process.env['NODE_ENV']) {
  let local = '';
  try {
    local = await readFile(new URL('../.env', import.meta.url), 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
  }
  process.env['NODE_ENV'] = parse(local)['NODE_ENV'] || 'development';
}

process.argv.splice(2, Infinity, 'start', '--watch');
await import('@nestjs/cli/bin/nest.js');
