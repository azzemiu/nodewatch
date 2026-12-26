import { randomBytes } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';

// Adds a random signing secret to apps/api/.env. Existing values are never changed.
const file = process.argv[2] ?? new URL('../.env', import.meta.url);

let existing = '';
try {
  existing = await readFile(file, 'utf8');
} catch (error) {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
}

if (parse(existing)['AUTH_JWT_SECRET']) {
  console.log('The API is already configured. Nothing was changed.');
} else {
  const line = `AUTH_JWT_SECRET=${randomBytes(48).toString('base64url')}\n`;
  if (existing) {
    await appendFile(file, existing.endsWith('\n') ? line : `\n${line}`);
  } else {
    const header = '# Local API settings. Never commit this file. See .env.example.\n';
    await writeFile(file, header + line, { mode: 0o600 });
  }
  console.log('Generated a signing secret for access tokens in the API settings.');
}
