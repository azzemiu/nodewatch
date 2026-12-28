import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isDatabaseUnavailable, isTransactionConflict, isUniqueViolation } from '@nodewatch/db';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { getRequestId, getRequestPath } from '../logging/request-logging.js';
import {
  ApiException,
  DatabaseConflictException,
  DatabaseUnavailableException,
  type FieldError,
} from './api-exception.js';
import type { ErrorResponseDto } from './error-response.dto.js';

interface ErrorDescription {
  status: number;
  code: string;
  message: string;
  errors?: FieldError[] | undefined;
  retryAfterSeconds?: number | undefined;
}

const DEFAULT_MESSAGES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad request',
  [HttpStatus.UNAUTHORIZED]: 'Authentication is required',
  [HttpStatus.FORBIDDEN]: 'Access is denied',
  [HttpStatus.NOT_FOUND]: 'Resource not found',
  [HttpStatus.CONFLICT]: 'The request conflicts with existing data',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'The request body is too large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Too many requests',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'An unexpected error occurred',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'The service is temporarily unavailable',
};

/** Describes a status without using the text of the original error. */
function describeStatus(status: number): ErrorDescription {
  const isClientError = status < 500;
  return {
    status,
    code: HttpStatus[status] ?? (isClientError ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR'),
    message: DEFAULT_MESSAGES[status] ?? (isClientError ? 'Bad request' : 'An error occurred'),
  };
}

/** Reads the status of errors raised by Express middleware, such as the body parser. */
function middlewareStatus(exception: unknown): number | undefined {
  if (!(exception instanceof Error) || !('status' in exception)) return undefined;
  const { status } = exception;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

function describe(exception: unknown): ErrorDescription {
  if (exception instanceof ApiException) {
    const { code, message, errors, retryAfterSeconds } = exception;
    return { status: exception.getStatus(), code, message, errors, retryAfterSeconds };
  }
  if (isDatabaseUnavailable(exception)) return describe(new DatabaseUnavailableException());
  if (isTransactionConflict(exception)) return describe(new DatabaseConflictException());
  if (isUniqueViolation(exception)) return describeStatus(HttpStatus.CONFLICT);
  if (exception instanceof HttpException) return describeStatus(exception.getStatus());
  return describeStatus(middlewareStatus(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);
}

/**
 * Turns every error into the documented response. Only `ApiException` controls its text.
 * Other messages are replaced, because Nest and Express put request data into some of them,
 * for example the full URL of an unknown route. Details of server errors go to the log.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    this.respond(exception, http.getRequest<Request>(), http.getResponse<Response>());
  }

  /**
   * Express handlers for requests outside the API prefix, which Nest does not cover. They
   * replace the HTML pages of Express. Register them after all routes.
   */
  fallbackHandlers(): [RequestHandler, ErrorRequestHandler] {
    return [
      (request, response) => this.respond(new NotFoundException(), request, response),
      // Express recognizes error handlers by their four parameters.
      (error: unknown, request, response, _next) => this.respond(error, request, response),
    ];
  }

  private respond(exception: unknown, request: Request, response: Response): void {
    const { status, code, message, errors, retryAfterSeconds } = describe(exception);
    const requestId = getRequestId(response);

    if (status >= 500) {
      const detail = exception instanceof Error ? exception.stack : 'A non-error value was thrown';
      this.logger.error('Request failed', { requestId, code, detail });
    }
    if (response.headersSent) {
      // Too late to send an error. Closing the connection tells the client it is incomplete.
      response.destroy();
      return;
    }
    if (retryAfterSeconds !== undefined) response.setHeader('Retry-After', retryAfterSeconds);
    const body: ErrorResponseDto = {
      statusCode: status,
      code,
      message,
      path: getRequestPath(request),
      timestamp: new Date().toISOString(),
      requestId,
      ...(errors && { errors }),
    };
    response.status(status).json(body);
  }
}
