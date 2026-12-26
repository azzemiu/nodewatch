import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Serves the documentation at /docs and the OpenAPI document at /docs-json. */
export function setupSwagger(app: INestApplication): void {
  const metadata = new DocumentBuilder()
    .setTitle('Nodewatch API')
    .setDescription(
      'REST API for infrastructure monitoring, incident management and IT team collaboration.',
    )
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, metadata), {
    customSiteTitle: 'Nodewatch API',
    raw: ['json'],
  });
}
