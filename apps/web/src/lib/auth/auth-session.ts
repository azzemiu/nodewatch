import type {
  AccessTokenResponse,
  ChangePasswordRequest,
  LoginRequest,
  MessageResponse,
} from '@nodewatch/shared';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import {
  type ApiPath,
  type ApiRequest,
  type HttpMethod,
  HttpMethods,
} from '@/lib/api/http-methods';
import { AuthorizedClient, authApi } from './auth-api';
import { SessionEndedError } from './auth-errors';
import { afterRunningRefresh } from './running-refresh';
import { type EndReason, TabCoordinator, type TabMessage } from './tab-coordinator';

export type AuthState =
  /** It is not known yet whether there is a session. */
  | { status: 'initializing' }
  /** `problem` is set while the access token cannot be renewed. */
  | { status: 'authenticated'; userId: string; problem?: unknown }
  /** Without a reason, there was no session when the application started. */
  | { status: 'unauthenticated'; reason?: EndReason | 'password-changed' }
  /** The API could not say whether there is a session. The user may still be signed in. */
  | { status: 'unavailable'; problem: unknown };

/** Tokens are renewed this long before they expire, or after 80% of a short lifetime. */
const RENEWAL_MARGIN_MS = 60_000;
const RETRY_DELAY_MS = 30_000;

interface Session {
  readonly userId: string;
  sessionId: string;
  accessToken: string;
  renewAt: number;
  expiresAt: number;
  /** Aborts when the session ends, which cancels its requests. */
  readonly end: AbortController;
}

/** Only identifies the session. The API decides whether the token is valid. */
const claimsSchema = z.object({ sub: z.string().min(1), sid: z.string().min(1) });

function readClaims(accessToken: string) {
  try {
    const payload = (accessToken.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    return claimsSchema.parse(JSON.parse(atob(payload)));
  } catch {
    // Without the cause, because it could contain a part of the token.
    throw new ApiError('invalid-response', 'The server sent an unexpected response');
  }
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof ApiError && codes.includes(error.code ?? '');
}

function createSession(response: AccessTokenResponse, requestedAt: number): Session {
  const { sub, sid } = readClaims(response.accessToken);
  const lifetime = response.expiresIn * 1000;
  return {
    userId: sub,
    sessionId: sid,
    accessToken: response.accessToken,
    renewAt: requestedAt + lifetime - Math.min(RENEWAL_MARGIN_MS, lifetime * 0.2),
    expiresAt: requestedAt + lifetime,
    end: new AbortController(),
  };
}

/** Sends requests as the signed-in user. The access token stays inside `AuthSession`. */
class ProtectedClient extends HttpMethods {
  constructor(
    private readonly send: (
      method: HttpMethod,
      path: ApiPath,
      options?: ApiRequest,
    ) => Promise<unknown>,
  ) {
    super();
  }

  override request(method: HttpMethod, path: ApiPath, options?: ApiRequest): Promise<unknown> {
    return this.send(method, path, options);
  }
}

/**
 * Knows whether the user is signed in, and keeps the access token in memory.
 *
 * Each refresh token works once, and using it again ends the session. Therefore every request
 * that changes the refresh cookie runs in `tabs.exclusive`, and a refresh whose outcome is
 * unknown is never repeated automatically.
 */
export class AuthSession {
  readonly api = new ProtectedClient((method, path, options) =>
    this.request(method, path, options),
  );

  private state: AuthState = { status: 'initializing' };
  private current: Session | undefined;
  private renewal: { of: Session | undefined; result: Promise<void> } | undefined;
  /** Until then, no refresh starts without the user. Infinity after an unknown outcome. */
  private blockedUntil = 0;
  private problem: unknown;

  private isStarted = false;
  private checkAt: number | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly stateListeners = new Set<() => void>();
  private readonly endListeners = new Set<() => void>();
  private readonly accountListeners = new Set<() => void>();

  constructor(
    /** For public endpoints. */
    readonly publicApi: HttpMethods,
    private readonly tabs = new TabCoordinator(),
  ) {}

  // State

  readonly getState = (): AuthState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  /** Runs when the user signs out or changes, before the new state becomes visible. */
  onEnd(listener: () => void): () => void {
    this.endListeners.add(listener);
    return () => this.endListeners.delete(listener);
  }

  /** Runs when another tab has changed the profile or the sessions of the user. */
  onAccountChange(listener: () => void): () => void {
    this.accountListeners.add(listener);
    return () => this.accountListeners.delete(listener);
  }

  /** Tells the other tabs that the profile or the sessions have changed, but not how. */
  readonly announceAccountChange = (): void => this.tabs.post({ type: 'account' });

  /** Restores the session of the browser and keeps it fresh. Can be called repeatedly. */
  readonly start = (): void => {
    if (this.isStarted) return;
    this.isStarted = true;
    this.tabs.open(this.receive);
    document.addEventListener('visibilitychange', this.check);
    window.addEventListener('online', this.check);
    if (this.state.status === 'initializing') void this.renewQuietly();
    else this.schedule(this.checkAt);
  };

  /** Removes timers and listeners. A running refresh finishes, because its cookie counts. */
  readonly stop = (): void => {
    this.isStarted = false;
    this.tabs.close();
    document.removeEventListener('visibilitychange', this.check);
    window.removeEventListener('online', this.check);
    clearTimeout(this.timer);
  };

  /** Tries again after a problem. Call this only when the user asks for it. */
  readonly retry = async (): Promise<void> => {
    this.blockedUntil = 0;
    await this.renewQuietly();
  };

  // Actions of the user. Failures reject and leave the state as it is.

  readonly signIn = (credentials: LoginRequest): Promise<void> => {
    this.start();
    return this.tabs.exclusive(async () => {
      const requestedAt = Date.now();
      const response = await authApi.login(this.publicApi, credentials);
      this.replace(createSession(response, requestedAt));
      this.tabs.post({ type: 'changed' });
    });
  };

  /**
   * Scripts cannot delete the cookie. If the API cannot be reached, the user therefore stays
   * signed in and has to be told, instead of leaving a session behind on a shared computer.
   */
  readonly signOut = (): Promise<void> => {
    this.start();
    return this.tabs.exclusive(async () => {
      const session = this.current;
      const { publicApi } = this;
      await authApi.logout(
        session ? new AuthorizedClient(publicApi, session.accessToken) : publicApi,
      );
      if (session) this.endEverywhere(session, 'signed-out');
      else {
        this.schedule(undefined);
        this.setState({ status: 'unauthenticated', reason: 'signed-out' });
        this.tabs.post({ type: 'changed' });
      }
    });
  };

  readonly signOutEverywhere = (): Promise<void> => this.endWith((http) => authApi.logoutAll(http));

  /** Ends all sessions, so the user has to sign in with the new password. */
  readonly changePassword = (body: ChangePasswordRequest): Promise<MessageResponse> =>
    this.endWith((http) => authApi.changePassword(http, body), 'password-changed');

  readonly revokeSession = (id: string): Promise<void> => {
    if (id === this.current?.sessionId) {
      return this.endWith((http) => authApi.revokeSession(http, id));
    }
    return authApi.revokeSession(this.api, id);
  };

  /** Asks the API whether the session still exists, after something that may have ended it. */
  readonly revalidate = async (): Promise<void> => {
    if (this.current) await this.renewQuietly();
  };

  // Requests

  private async request(
    method: HttpMethod,
    path: ApiPath,
    options: ApiRequest = {},
  ): Promise<unknown> {
    this.start();
    const session = await this.requireSession();
    const { signal } = session.end;
    const send = async () => {
      const result = await new AuthorizedClient(this.publicApi, session.accessToken).request(
        method,
        path,
        { ...options, signal: options.signal ? AbortSignal.any([options.signal, signal]) : signal },
      );
      // The answer may arrive in the moment in which the session ends.
      signal.throwIfAborted();
      return result;
    };

    options.signal?.throwIfAborted();
    const usedToken = session.accessToken;
    try {
      return await send();
    } catch (error) {
      // The API checks the token first, so it has not carried out the request.
      if (!hasCode(error, 'UNAUTHORIZED')) throw error;
      signal.throwIfAborted();
      // Another request may have renewed the token in the meantime.
      if (session.accessToken === usedToken) await this.renew();
      // Never repeat the request for another user.
      signal.throwIfAborted();
      return send();
    }
  }

  /** Waits until the session is known and its token can be used. */
  private async requireSession(): Promise<Session> {
    if (this.state.status === 'initializing') await this.renewQuietly();
    const session = this.current;
    if (!session) {
      throw this.state.status === 'unavailable' ? this.state.problem : new SessionEndedError();
    }
    if (Date.now() >= session.renewAt) {
      try {
        await this.renew();
      } catch (error) {
        // The remaining lifetime is still useful when only the renewal fails.
        if (session.end.signal.aborted || Date.now() >= session.expiresAt) throw error;
      }
      session.end.signal.throwIfAborted();
    }
    return session;
  }

  /** For requests that end the current session. No refresh can happen at the same time. */
  private async endWith<T>(
    action: (http: HttpMethods) => Promise<T>,
    reason: EndReason | 'password-changed' = 'signed-out',
  ): Promise<T> {
    this.start();
    const session = await this.requireSession();
    return this.tabs.exclusive(async () => {
      session.end.signal.throwIfAborted();
      const send = () => action(new AuthorizedClient(this.publicApi, session.accessToken));
      const result = await send().catch(async (error: unknown) => {
        if (!hasCode(error, 'UNAUTHORIZED')) throw error;
        await this.sendRenewal();
        session.end.signal.throwIfAborted();
        return send();
      });
      // Tabs with an older version do not know the other reason, and have to end as well.
      this.tabs.post({ type: 'ended', sessionId: session.sessionId, reason: 'signed-out' });
      this.end(session, reason);
      return result;
    });
  }

  // Refresh

  /** All callers in this tab share one refresh. */
  private renew(): Promise<void> {
    const of = this.current;
    if (this.renewal && this.renewal.of === of) return this.renewal.result;

    const usedToken = of?.accessToken;
    const result = this.tabs
      .exclusive(async () => {
        // While waiting, the user may have signed in or out, or the token was renewed.
        if (this.current === of && of?.accessToken === usedToken) await this.sendRenewal();
      })
      .finally(() => {
        if (this.renewal?.result === result) this.renewal = undefined;
      });
    this.renewal = { of, result };
    return result;
  }

  /** The state describes the outcome. */
  private async renewQuietly(): Promise<void> {
    await this.renew().catch(() => {});
  }

  /** Needs the lock. */
  private async sendRenewal(): Promise<void> {
    if (Date.now() < this.blockedUntil) throw this.problem;
    let renewed: Session;
    try {
      renewed = await afterRunningRefresh(async () => {
        const requestedAt = Date.now();
        return createSession(await authApi.refresh(this.publicApi), requestedAt);
      });
    } catch (error) {
      this.handleRenewalFailure(error);
      throw hasCode(error, 'INVALID_REFRESH_TOKEN') ? new SessionEndedError() : error;
    }

    const { current } = this;
    if (current?.userId !== renewed.userId) {
      // Someone else signed in with this browser.
      this.replace(renewed);
      return;
    }
    const { sessionId, accessToken, renewAt, expiresAt } = renewed;
    Object.assign(current, { sessionId, accessToken, renewAt, expiresAt });
    this.accept(current);
  }

  private handleRenewalFailure(error: unknown): void {
    if (hasCode(error, 'INVALID_REFRESH_TOKEN')) {
      if (this.current) this.endEverywhere(this.current, 'expired');
      else if (this.state.status !== 'unauthenticated') {
        this.setState({ status: 'unauthenticated' });
        // It is not known here which session is over, so the other tabs ask the API.
        this.tabs.post({ type: 'missing' });
      }
      return;
    }

    this.problem = error;
    // The API sends these codes before it uses the token. After all other failures, such as a
    // lost connection, it may have consumed the token. Sending it again would end the session.
    if (hasCode(error, 'DATABASE_UNAVAILABLE', 'RATE_LIMITED')) {
      const retryAt =
        (error instanceof ApiError ? error.retryAt : undefined) ?? Date.now() + RETRY_DELAY_MS;
      this.blockedUntil = hasCode(error, 'RATE_LIMITED') ? retryAt : 0;
      this.schedule(retryAt);
    } else {
      this.blockedUntil = Infinity;
      this.schedule(undefined);
    }

    if (this.current) {
      const { userId } = this.current;
      this.setState({ status: 'authenticated', userId, problem: error });
    } else if (this.state.status !== 'unauthenticated') {
      this.setState({ status: 'unavailable', problem: error });
    }
  }

  /** Renews the token when it is time, unless nobody is looking at the page. */
  private readonly check = (): void => {
    if (this.checkAt === undefined) return;
    // Both have an event that calls this method again.
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    if (Date.now() >= this.checkAt) void this.renewQuietly();
    else this.schedule(this.checkAt);
  };

  private schedule(checkAt: number | undefined): void {
    clearTimeout(this.timer);
    this.checkAt = checkAt;
    if (checkAt === undefined || !this.isStarted) return;
    this.timer = setTimeout(this.check, Math.max(0, checkAt - Date.now()));
  }

  // Changes of the session

  private replace(session: Session): void {
    if (this.current) this.abandon(this.current);
    this.current = session;
    this.accept(session);
  }

  private accept({ userId, renewAt }: Session): void {
    this.blockedUntil = 0;
    this.problem = undefined;
    // Without a shared lock, the timers of tabs that opened together would collide. Tokens
    // are then renewed only when a request needs it.
    this.schedule(this.tabs.hasSharedLock ? renewAt : undefined);
    const { state } = this;
    if (state.status === 'authenticated' && state.userId === userId && !state.problem) return;
    this.setState({ status: 'authenticated', userId });
  }

  private endEverywhere(session: Session, reason: EndReason): void {
    this.tabs.post({ type: 'ended', sessionId: session.sessionId, reason });
    this.end(session, reason);
  }

  private end(session: Session, reason: EndReason | 'password-changed'): void {
    if (this.current !== session) return;
    this.current = undefined;
    this.blockedUntil = 0;
    this.schedule(undefined);
    this.abandon(session);
    this.setState({ status: 'unauthenticated', reason });
  }

  private abandon(session: Session): void {
    session.end.abort(new SessionEndedError());
    for (const listener of this.endListeners) listener();
  }

  private readonly receive = (message: TabMessage): void => {
    if (message.type === 'changed') {
      // The new cookie has nothing to do with an earlier problem.
      this.blockedUntil = 0;
      void this.renewQuietly();
    } else if (message.type === 'missing') {
      void this.revalidate();
    } else if (message.type === 'account') {
      for (const listener of this.accountListeners) listener();
    } else if (this.current?.sessionId === message.sessionId) {
      this.end(this.current, message.reason);
    }
  };

  private setState(state: AuthState): void {
    this.state = state;
    for (const listener of this.stateListeners) listener();
  }
}
