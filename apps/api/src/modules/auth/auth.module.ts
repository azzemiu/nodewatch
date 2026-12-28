import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppConfig } from '../../config/app-config.js';
import { MailModule } from '../mail/mail.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { AccessTokenGuard } from './guards/access-token.guard.js';
import { createRateLimits } from './guards/rate-limit.guard.js';
import { PasswordManagementService } from './password-management.service.js';
import { AccessTokenService } from './services/access-token.service.js';
import { AccountEmailService } from './services/account-email.service.js';
import { AuthCleanupService } from './services/auth-cleanup.service.js';
import { EmailTokenService } from './services/email-token.service.js';
import { PasswordService } from './services/password.service.js';
import { ReauthenticationService } from './services/reauthentication.service.js';
import { RefreshCookieService } from './services/refresh-cookie.service.js';
import { SessionService } from './services/session.service.js';

const ALGORITHM = 'HS256';

@Module({
  imports: [
    MailModule,
    UsersModule,
    JwtModule.registerAsync({
      inject: [AppConfig],
      useFactory: ({ auth }: AppConfig) => ({
        secret: auth.jwtSecret,
        signOptions: {
          algorithm: ALGORITHM,
          expiresIn: auth.accessTokenTtlSeconds,
          issuer: auth.jwtIssuer,
          audience: auth.jwtAudience,
        },
        verifyOptions: {
          algorithms: [ALGORITHM],
          issuer: auth.jwtIssuer,
          audience: auth.jwtAudience,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig, Reflector],
      useFactory: ({ auth }: AppConfig, reflector: Reflector) =>
        createRateLimits(auth.rateLimits, reflector),
    }),
  ],
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    EmailVerificationService,
    PasswordManagementService,
    AccessTokenService,
    AccountEmailService,
    AuthCleanupService,
    EmailTokenService,
    PasswordService,
    ReauthenticationService,
    RefreshCookieService,
    SessionService,
    // Applies to the whole application, so new endpoints are protected by default.
    { provide: APP_GUARD, useClass: AccessTokenGuard },
  ],
  exports: [ReauthenticationService],
})
export class AuthModule {}
