import { z } from 'zod';

/*
 * Zod builds faster parsers with `new Function`. A strict Content Security Policy forbids that,
 * and browsers report even the attempt. The answers of the API are small. This must run before
 * the first schema is created, so `main.tsx` imports it first.
 */
z.config({ jitless: true });
