import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/errors/api-exception.js';
import { ApiErrors } from '../../common/openapi/api-errors.decorator.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { type AuthenticatedUser, CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { LoginDto, RegisterDto, UpdateProfileDto, UserProfileDto } from './dto/account.dto.js';
import { MessageDto } from './dto/account-recovery.dto.js';
import {
  AccessTokenDto,
  LoginResponseDto,
  LogoutOthersDto,
  SessionDto,
  SessionParamsDto,
} from './dto/session.dto.js';
import { CSRF_HEADER, CsrfGuard } from './guards/csrf.guard.js';
import { RateLimit, RateLimitGuard } from './guards/rate-limit.guard.js';
import { RefreshCookieService } from './services/refresh-cookie.service.js';
import { SessionService } from './services/session.service.js';

const ApiCsrfHeader = () =>
  ApiHeader({
    name: CSRF_HEADER,
    required: true,
    description: 'Always 1. Shows that the request does not come from another site',
    schema: { type: 'string', enum: ['1'] },
  });

@ApiTags('Authentication')
@ApiErrors({ 500: 'Unexpected error', 503: 'No database connection' })
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly sessions: SessionService,
    private readonly cookie: RefreshCookieService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(RateLimitGuard)
  @RateLimit(['registerPerIp'])
  @ApiOperation({
    summary: 'Create an account and send a verification email',
    description:
      'Does not sign in. The response is the same when the address is already registered. The existing account is then not changed and no email is sent.',
  })
  @ApiAcceptedResponse({ type: MessageDto })
  @ApiErrors({ 400: 'Invalid data', 429: 'Too many attempts' })
  async register(@Body() body: RegisterDto): Promise<MessageDto> {
    await this.auth.register(body);
    return {
      message:
        'If this email address is not registered yet, you will receive an email to verify it. If you already have an account, sign in or reset your password.',
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit(['loginPerIp', 'loginPerAccount'])
  @ApiOperation({
    summary: 'Sign in and start a session',
    description: 'Returns an access token and sets the refresh token as an HttpOnly cookie.',
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiErrors({ 400: 'Invalid data', 401: 'Wrong credentials', 429: 'Too many attempts' })
  async login(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponseDto> {
    const { body: result, session } = await this.auth.login(body, request.get('user-agent'));
    this.cookie.write(response, session.refreshToken, session.expiresAt);
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, RateLimitGuard)
  @RateLimit(['refreshPerIp'])
  @ApiCsrfHeader()
  @ApiOperation({
    summary: 'Get a new access token',
    description:
      'Uses the refresh cookie and replaces it. Each refresh token works once. Using it again ends the session, so clients must not send this request in parallel.',
  })
  @ApiOkResponse({ type: AccessTokenDto })
  @ApiErrors({
    401: 'The session has ended, or the refresh token is missing, invalid or already used',
    403: 'Untrusted origin or missing CSRF header',
    429: 'Too many attempts',
  })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenDto> {
    const refreshToken = this.cookie.read(request);
    const renewed = refreshToken ? await this.auth.refresh(refreshToken) : undefined;
    if (!renewed) {
      this.cookie.clear(response);
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'The session has ended. Sign in again',
      );
    }
    this.cookie.write(response, renewed.session.refreshToken, renewed.session.expiresAt);
    return renewed.body;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @ApiBearerAuth()
  @ApiCsrfHeader()
  @ApiOperation({
    summary: 'End the current session',
    description:
      'Finds the session by the refresh cookie and, when it is sent, by the access token. Neither has to be valid, so signing out also works after the access token has expired.',
  })
  @ApiNoContentResponse({ description: 'The session has ended and the cookie is removed' })
  @ApiErrors({ 403: 'Untrusted origin or missing CSRF header' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.cookie.read(request), request.get('authorization'));
    this.cookie.clear(response);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'End all sessions of the current user, including this one' })
  @ApiNoContentResponse({ description: 'All sessions have ended and the cookie is removed' })
  @ApiErrors({ 401: 'No valid access token' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.revokeAll(user.id);
    this.cookie.clear(response);
  }

  @Post('logout-others')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit(['accountChangePerUser'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'End all other sessions of the current user',
    description:
      'The session of the access token continues, with the same tokens. The others lose access at once and cannot be renewed. Repeating the request is safe.',
  })
  @ApiOkResponse({ type: LogoutOthersDto })
  @ApiErrors({
    401: 'No valid access token, or this session has just ended',
    429: 'Too many attempts',
  })
  async logoutOthers(@CurrentUser() user: AuthenticatedUser): Promise<LogoutOthersDto> {
    return { revokedSessions: await this.auth.logoutOthers(user) };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the account of the current user' })
  @ApiOkResponse({ type: UserProfileDto })
  @ApiErrors({ 401: 'No valid access token' })
  getCurrentUser(@CurrentUser() { id }: AuthenticatedUser): Promise<UserProfileDto> {
    return this.users.getProfile(id);
  }

  @Patch('me')
  @UseGuards(RateLimitGuard)
  @RateLimit(['accountChangePerUser'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the name of the current user',
    description:
      'The rules are those of the registration. Sessions, the address and memberships stay as they are, and other fields are rejected.',
  })
  @ApiOkResponse({ type: UserProfileDto })
  @ApiErrors({ 400: 'Invalid data', 401: 'No valid access token', 429: 'Too many attempts' })
  updateCurrentUser(
    @CurrentUser() { id }: AuthenticatedUser,
    @Body() body: UpdateProfileDto,
  ): Promise<UserProfileDto> {
    return this.users.updateName(id, body);
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the active sessions of the current user' })
  @ApiOkResponse({ type: [SessionDto] })
  @ApiErrors({ 401: 'No valid access token' })
  async listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionDto[]> {
    const sessions = await this.sessions.listActive(user.id);
    return sessions.map((session) => ({ ...session, isCurrent: session.id === user.sessionId }));
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'End one session of the current user' })
  @ApiNoContentResponse({ description: 'The session has ended' })
  @ApiErrors({
    400: 'The ID is not a UUID',
    401: 'No valid access token',
    404: 'The current user has no active session with this ID',
  })
  async revokeSession(
    @Param() { id }: SessionParamsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (!(await this.sessions.revoke(id, user.id))) {
      throw new ApiException(HttpStatus.NOT_FOUND, 'SESSION_NOT_FOUND', 'Session not found');
    }
    if (id === user.sessionId) this.cookie.clear(response);
  }
}
