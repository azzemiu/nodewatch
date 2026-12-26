import { type DynamicModule, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/errors/api-exception.filter.js';
import { AppLogger } from './common/logging/app-logger.js';
import { REQUEST_ID_HEADER, requestLogging } from './common/logging/request-logging.js';
import { setupSwagger } from './common/openapi/swagger.js';
import { RequestValidationPipe } from './common/validation/request-validation.pipe.js';
import type { AppConfig } from './config/app-config.js';

const BODY_LIMIT = '100kb';

/** Builds and initializes the application without listening. Tests can pass a module with extra controllers. */
export async function createApp(
  config: AppConfig,
  module: DynamicModule = AppModule.register(config),
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(module, {
    logger: new AppLogger(config),
    abortOnError: false,
    bodyParser: false,
  });

  // First, so that every response has a request ID, including those of the middleware below.
  app.use(requestLogging());
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Without HTTPS, this directive would break the documentation page.
        directives: { upgradeInsecureRequests: config.environment === 'production' ? [] : null },
      },
    }),
  );
  app.enableCors({ origin: [...config.corsOrigins], exposedHeaders: [REQUEST_ID_HEADER] });
  app.useBodyParser('json', { limit: BODY_LIMIT });

  app.setGlobalPrefix(config.prefix);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new RequestValidationPipe());
  const exceptionFilter = new ApiExceptionFilter();
  app.useGlobalFilters(exceptionFilter);
  if (config.swaggerEnabled) setupSwagger(app);

  // Registers the routes, so that the fallback handlers come last.
  await app.init();
  app.use(...exceptionFilter.fallbackHandlers());
  return app;
}
