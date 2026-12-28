import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';

/**
 * Tests of the prototypes at /dev/concepts. They are not part of the production build, so these run
 * against a development server, and need neither Docker nor the API.
 */
export default defineConfig({
  ...config,
  testDir: 'prototype',
  globalSetup: './environment/prototype.ts',
});
