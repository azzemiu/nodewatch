import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

const context = new AsyncLocalStorage<{ requestId: string }>();

/** Request ID of the code that is running, for log records written outside of controllers. */
export function currentRequestId(): string | undefined {
  return context.getStore()?.requestId;
}

export function getRequestId(response: Response): string {
  return response.get(REQUEST_ID_HEADER) ?? '';
}

/** The query is left out because it can contain tokens or personal data. */
export function getRequestPath(request: Request): string {
  return request.originalUrl.split('?', 1)[0] ?? '';
}

/**
 * Assigns a request ID and writes one record per request. Headers, query and body are never
 * logged. An ID sent by the client is ignored, because it could be forged or repeated.
 */
export function requestLogging() {
  const logger = new Logger('HTTP');

  return (request: Request, response: Response, next: NextFunction): void => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    response.setHeader(REQUEST_ID_HEADER, requestId);

    response.once('close', () => {
      const { statusCode, writableFinished } = response;
      const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'log';
      logger[level](writableFinished ? 'Request completed' : 'Request aborted', {
        requestId,
        method: request.method,
        path: getRequestPath(request),
        statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
    context.run({ requestId }, next);
  };
}
