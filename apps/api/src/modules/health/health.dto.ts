import { ApiProperty } from '@nestjs/swagger';

export class HealthDto {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';

  @ApiProperty({ enum: ['nodewatch-api'] })
  service!: 'nodewatch-api';

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;
}

export class ReadinessDto {
  @ApiProperty({ enum: ['ready'] })
  status!: 'ready';

  @ApiProperty({ enum: ['connected'] })
  database!: 'connected';

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;
}
