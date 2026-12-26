import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { type AppConfig, LOG_LEVELS, type LogLevelName } from '../../config/app-config.js';
import { currentRequestId } from './request-logging.js';

function toNestLevel(level: LogLevelName): LogLevel {
  return level === 'info' ? 'log' : level;
}

type JsonLogArguments = Parameters<ConsoleLogger['getJsonLogObject']>;
type JsonLogObject = ReturnType<ConsoleLogger['getJsonLogObject']>;

/** Readable text in development, one JSON object per line everywhere else. */
export class AppLogger extends ConsoleLogger {
  constructor({ environment, logLevel }: Pick<AppConfig, 'environment' | 'logLevel'>) {
    super({
      json: environment !== 'development',
      flattenParams: true,
      logLevels: LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(logLevel) + 1).map(toNestLevel),
    });
  }

  protected override getJsonLogObject(...args: JsonLogArguments): JsonLogObject {
    const requestId = currentRequestId();
    const record = super.getJsonLogObject(...args);
    return {
      ...(requestId && { requestId }),
      ...record,
      level: record.level === 'log' ? 'info' : record.level,
      timestamp: new Date().toISOString(),
    } as unknown as JsonLogObject;
  }
}
