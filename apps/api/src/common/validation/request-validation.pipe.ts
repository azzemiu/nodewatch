import { HttpStatus, Injectable, type ValidationError, ValidationPipe } from '@nestjs/common';
import { ApiException, type FieldError } from '../errors/api-exception.js';

function toFieldErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap(({ property, constraints, children = [] }) => {
    const field = parent ? `${parent}.${property}` : property;
    const own = constraints ? [{ field, messages: Object.values(constraints) }] : [];
    return [...own, ...toFieldErrors(children, field)];
  });
}

/**
 * Validates DTOs and rejects properties they do not declare. Values keep the type they were
 * sent with. Use `@Type` in a DTO, or a parse pipe on a parameter, to convert them.
 */
@Injectable()
export class RequestValidationPipe extends ValidationPipe {
  constructor() {
    super({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      exceptionFactory: (errors) =>
        new ApiException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Invalid request data',
          toFieldErrors(errors),
        ),
    });
  }

  /** Nest would turn an empty query value into 0 and other text into NaN. */
  protected override transformPrimitive(value: unknown): unknown {
    return value;
  }
}
