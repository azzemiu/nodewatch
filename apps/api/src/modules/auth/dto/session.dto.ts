import { ApiProperty } from '@nestjs/swagger';
import type {
  AccessTokenResponse,
  LoginResponse,
  LogoutOthersResponse,
  SessionResponse,
} from '@nodewatch/shared';
import { IsUUID } from 'class-validator';
import { UserSummaryDto } from './account.dto.js';

export class AccessTokenDto implements AccessTokenResponse {
  @ApiProperty({ description: 'Send it in the header "Authorization: Bearer <token>"' })
  accessToken!: string;

  @ApiProperty({ enum: ['Bearer'] })
  tokenType!: 'Bearer';

  @ApiProperty({ example: 900, description: 'Lifetime of the access token in seconds' })
  expiresIn!: number;
}

export class LoginResponseDto extends AccessTokenDto implements LoginResponse {
  @ApiProperty()
  user!: UserSummaryDto;
}

export class SessionDto implements SessionResponse<Date> {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Whether this session sent the request' })
  isCurrent!: boolean;

  @ApiProperty({ type: String, nullable: true, description: 'Browser reported at sign-in' })
  userAgent!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'Time of the sign-in or of the last refresh' })
  lastActivityAt!: Date;

  @ApiProperty({ description: 'The session ends at this time, even when it is in use' })
  expiresAt!: Date;
}

export class LogoutOthersDto implements LogoutOthersResponse {
  @ApiProperty({ example: 2, minimum: 0, description: 'How many sessions this request ended' })
  revokedSessions!: number;
}

export class SessionParamsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}
