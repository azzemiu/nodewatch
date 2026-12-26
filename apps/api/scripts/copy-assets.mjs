// The test build uses the TypeScript compiler alone, which leaves out other files. The Nest
// command copies them for `build` and `dev`, see nest-cli.json.
import { cpSync } from 'node:fs';

const ASSETS = 'src/modules/mail/assets';
cpSync(
  new URL(`../${ASSETS}`, import.meta.url),
  new URL(`../build/test/${ASSETS}`, import.meta.url),
  {
    recursive: true,
  },
);
