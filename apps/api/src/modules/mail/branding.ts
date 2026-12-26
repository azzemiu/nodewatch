import { readFileSync } from 'node:fs';

/**
 * The only image in emails. It is part of each message, because images from a server would
 * tell its operator who opens which message. Read at startup, so a build without the file
 * fails at once and not with the first email.
 */
export const LOGO = {
  cid: 'signal-logo@nodewatch.local',
  filename: 'nodewatch.png',
  contentType: 'image/png',
  contentDisposition: 'inline',
  content: readFileSync(new URL('./assets/nodewatch-logo.png', import.meta.url)),
} as const;

/** In pixels. The file has four times this size for sharp screens. */
export const LOGO_SIZE = { width: 140, height: 23 } as const;
