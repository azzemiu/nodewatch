import { ApiProperty } from '@nestjs/swagger';
import type { HealthResponse, ReadinessResponse } from '@nodewatch/shared';

export class HealthDto implements HealthResponse {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';

  @ApiProperty({ enum: ['nodewatch-api'] })
  service!: 'nodewatch-api';

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;
}

export class ReadinessDto implements ReadinessResponse {
  @ApiProperty({ enum: ['ready'] })
  status!: 'ready';

  @ApiProperty({ enum: ['connected'] })
  database!: 'connected';

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;
}
