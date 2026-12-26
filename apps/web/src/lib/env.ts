import { z } from 'zod';

/** Suits local development. */
export const DEFAULT_ENV = {
  VITE_API_URL: 'http://localhost:3000/api/v1',
  VITE_APP_NAME: 'Nodewatch',
};

const envSchema = z.object({
  VITE_API_URL: z
    .url({ protocol: /^https?$/, error: 'must look like http://localhost:3000/api/v1' })
    .refine((url) => !/[?#]/.test(url), 'must not contain a query or a fragment')
    .transform((url) => new URL(url).href.replace(/\/+$/, ''))
    .default(DEFAULT_ENV.VITE_API_URL),
  VITE_APP_NAME: z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(40, 'must have at most 40 characters')
    .default(DEFAULT_ENV.VITE_APP_NAME),
});

export interface PublicConfig {
  apiUrl: string;
  appName: string;
}

/** Validates the public settings. The build runs this too, so a deployed value is valid. */
export function parseEnv(env: object): PublicConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(({ path, message }) => `${path.join('.')} ${message}`);
    throw new Error(`Invalid configuration: ${problems.join('; ')}`);
  }
  return { apiUrl: result.data.VITE_API_URL, appName: result.data.VITE_APP_NAME };
}
