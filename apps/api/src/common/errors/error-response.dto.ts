import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ErrorResponse, FieldError } from '@nodewatch/shared';

export class FieldErrorDto implements FieldError {
  @ApiProperty({ example: 'name' })
  field!: string;

  @ApiProperty({ type: [String], example: ['name must be a string'] })
  messages!: string[];
}

export class ErrorResponseDto implements ErrorResponse {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({ example: 'VALIDATION_ERROR', description: 'Stable code for client logic' })
  code!: string;

  @ApiProperty({ example: 'Invalid request data' })
  message!: string;

  @ApiProperty({ example: '/api/v1/example', description: 'Request path without the query' })
  path!: string;

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;

  @ApiProperty({ format: 'uuid', description: 'Also sent in the X-Request-Id header' })
  requestId!: string;

  @ApiPropertyOptional({ type: [FieldErrorDto], description: 'Present for validation errors' })
  errors?: FieldErrorDto[];
}
