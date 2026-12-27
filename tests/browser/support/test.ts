import { type BrowserContext, expect, test as base } from '@playwright/test';
import { readAddress } from '../environment/addresses.js';
import { containsSecret, hideSecrets } from './secrets.js';

// Playwright requires the braces to see which fixtures a function uses.
/* eslint-disable no-empty-pattern */

interface Fixtures {
  /** Opens another browser, which shares no cookies with the page of the test. */
  openBrowser: () => Promise<BrowserContext>;
  /** Paths of all requests to the authentication API, in all browsers of the test. */
  authRequests: string[];
  watch: (context: BrowserContext) => void;
}

/** What no page may cause, whatever a test checks. */
const isForbidden = (text: string) =>
  /content.security.policy/i.test(text) || containsSecret(text) || /token=[\w-]/.test(text);

export const test = base.extend<Fixtures>({
  baseURL: async ({}, use) => use(readAddress('web')),

  authRequests: async ({}, use) => use([]),

  watch: [
    async ({ authRequests }, use, testInfo) => {
      const problems: string[] = [];
      await use((context) => {
        context.on('request', (request) => {
          const path = new URL(request.url()).pathname.split('/api/v1')[1];
          if (path?.startsWith('/auth/') && request.method() !== 'OPTIONS') authRequests.push(path);
        });
        context.on('weberror', (error) => problems.push(error.error().message));
        context.on('console', (message) => {
          if (isForbidden(message.text())) problems.push(message.text());
        });
      });
      // Reports of failures repeat what was typed and what the page contains.
      for (const error of testInfo.errors) {
        for (const key of ['message', 'stack', 'value', 'errorContext'] as const) {
          if (error[key] !== undefined) error[key] = hideSecrets(error[key]);
        }
      }
      expect(problems.map(hideSecrets), 'errors and secrets in the console').toEqual([]);
    },
    { auto: true },
  ],

  context: async ({ context, watch }, use) => {
    watch(context);
    await use(context);
  },

  openBrowser: async ({ browser, baseURL, watch }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext({ baseURL });
      contexts.push(context);
      watch(context);
      return context;
    });
    for (const context of contexts) await context.close();
  },
});

export { expect };
