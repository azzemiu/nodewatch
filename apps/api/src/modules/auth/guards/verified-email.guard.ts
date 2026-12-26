import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiException } from '../../../common/errors/api-exception.js';
import { ApiErrors } from '../../../common/openapi/api-errors.decorator.js';
import { DatabaseService } from '../../../database/database.service.js';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';

/** Reads the database on each request, so a verification takes effect immediately. */
@Injectable()
export class VerifiedEmailGuard implements CanActivate {
  // Not UsersService, so that modules can use the guard without importing anything.
  constructor(private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isVerified =
      user !== undefined &&
      (await this.database.client.user.count({
        where: { id: user.id, emailVerifiedAt: { not: null } },
      })) > 0;
    if (isVerified) return true;
    throw new ApiException(
      HttpStatus.FORBIDDEN,
      'EMAIL_NOT_VERIFIED',
      'Verify your email address first',
    );
  }
}

/** Restricts an endpoint to accounts with a verified address. Not for public endpoints. */
export function RequireVerifiedEmail() {
  return applyDecorators(
    UseGuards(VerifiedEmailGuard),
    ApiErrors({ 403: 'The email address is not verified' }),
  );
}
