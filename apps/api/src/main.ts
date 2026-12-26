import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { config as loadEnvFile } from 'dotenv';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/app-config.js';

async function bootstrap(): Promise<void> {
  loadEnvFile({ path: new URL('../.env', import.meta.url), quiet: true });
  const config = loadConfig(process.env);
  const app = await createApp(config);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  new Logger('Bootstrap').log('API started', {
    environment: config.environment,
    url: `${await app.getUrl()}/${config.prefix}/v1`,
    documentation: config.swaggerEnabled ? '/docs' : 'disabled',
  });
}

try {
  await bootstrap();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
  } else if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') {
    console.error('The API port is already in use. Set API_PORT to a free port.');
  } else {
    console.error('The API failed to start:', error);
  }
  process.exit(1);
}
