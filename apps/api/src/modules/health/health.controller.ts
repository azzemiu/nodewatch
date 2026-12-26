import { Controller, Get, Header } from '@nestjs/common';
import {
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatabaseUnavailableException } from '../../common/errors/api-exception.js';
import { ErrorResponseDto } from '../../common/errors/error-response.dto.js';
import { DatabaseService } from '../../database/database.service.js';
import { HealthDto, ReadinessDto } from './health.dto.js';

@ApiTags('Health')
@ApiInternalServerErrorResponse({ type: ErrorResponseDto, description: 'Unexpected error' })
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Confirm that the API process is running' })
  @ApiOkResponse({ type: HealthDto })
  getHealth(): HealthDto {
    return { status: 'ok', service: 'nodewatch-api', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Confirm that the API can serve requests and reach PostgreSQL' })
  @ApiOkResponse({ type: ReadinessDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto, description: 'No database connection' })
  async getReadiness(): Promise<ReadinessDto> {
    if (!(await this.database.isAvailable())) throw new DatabaseUnavailableException();
    return { status: 'ready', database: 'connected', timestamp: new Date().toISOString() };
  }
}
