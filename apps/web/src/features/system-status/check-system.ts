import type { HealthResponse, ReadinessResponse } from '@nodewatch/shared';
import { z } from 'zod';
import { api } from '@/lib/api/api';
import { ApiError } from '@/lib/api/api-error';

/** Together shorter than the refresh interval. The API itself limits its database check to 2 s. */
const TIMEOUT_MS = 6000;

export type ApiState = 'available' | 'unreachable' | 'timeout' | 'unexpected';
export type DatabaseState = 'connected' | 'unavailable' | 'unknown';

export interface SystemCheck {
  api: ApiState;
  database: DatabaseState;
  /** Duration of `GET /health`, measured in the browser. Only if the API is available. */
  apiDurationMs?: number;
  /** Duration of `GET /health/ready`. Only if the state of the database is known. */
  databaseDurationMs?: number;
  checkedAt: number;
  /** The last check that found the API and the database available. Can be this one. */
  lastSuccessAt?: number;
}

const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('nodewatch-api'),
  timestamp: z.iso.datetime(),
}) satisfies z.ZodType<HealthResponse>;

const readinessSchema = z.object({
  status: z.literal('ready'),
  database: z.literal('connected'),
  timestamp: z.iso.datetime(),
}) satisfies z.ZodType<ReadinessResponse>;

async function measure(request: () => Promise<unknown>): Promise<{
  durationMs: number;
  error?: ApiError;
}> {
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  try {
    await request();
    return { durationMs: elapsed() };
  } catch (error) {
    // Anything else is a cancellation or a mistake in the code.
    if (!(error instanceof ApiError)) throw error;
    return { durationMs: elapsed(), error };
  }
}

const API_STATES = {
  network: 'unreachable',
  timeout: 'timeout',
  http: 'unexpected',
  'invalid-response': 'unexpected',
} as const;

/**
 * Checks the API first and then, through it, the database. A failure is a result and not an
 * error. The database is reported as unavailable only if the API says so.
 */
export async function checkSystem(
  signal: AbortSignal,
  previousSuccessAt: number | undefined,
): Promise<SystemCheck> {
  const previous = previousSuccessAt === undefined ? {} : { lastSuccessAt: previousSuccessAt };
  const options = { signal, timeoutMs: TIMEOUT_MS };

  const health = await measure(() => api.get('/health', { ...options, schema: healthSchema }));
  if (health.error) {
    const state = API_STATES[health.error.kind];
    return { api: state, database: 'unknown', checkedAt: Date.now(), ...previous };
  }

  const readiness = await measure(() =>
    api.get('/health/ready', { ...options, schema: readinessSchema }),
  );
  const checkedAt = Date.now();
  const available = { api: 'available', apiDurationMs: health.durationMs, checkedAt } as const;
  const databaseDurationMs = readiness.durationMs;
  if (!readiness.error) {
    return { ...available, database: 'connected', databaseDurationMs, lastSuccessAt: checkedAt };
  }
  if (readiness.error.code === 'DATABASE_UNAVAILABLE') {
    return { ...available, database: 'unavailable', databaseDurationMs, ...previous };
  }
  return { ...available, database: 'unknown', ...previous };
}
