# Authentication

Users register with an email address and a password. Signing in starts a session, which provides two credentials:

| Credential    | Form                           | Lifetime                        | Kept by the client in      | Used for                       |
| ------------- | ------------------------------ | ------------------------------- | -------------------------- | ------------------------------ |
| Access token  | Signed JWT                     | 15 minutes                      | Memory                     | `Authorization: Bearer` header |
| Refresh token | Random value without a meaning | Until the session ends, 30 days | HttpOnly cookie, automatic | Getting a new access token     |

Users can verify their address, recover a forgotten password and change a known one. The [email guide](email.md) describes the messages and their tokens.

External identity providers and a second factor are not implemented. A valid token proves who the user is, not what they may do in a workspace. The [backend guide](backend.md#protecting-endpoints-of-a-workspace) describes that check.

## Architecture

```text
apps/api/src/modules/
  users/
    users.service.ts            Stores and reads accounts
    email.ts                    Normalizes addresses
  auth/
    auth.controller.ts          Registration, sign-in and sessions over HTTP
    account.controller.ts       Verification and passwords over HTTP
    auth.service.ts             Registration, sign-in, renewal and sign-out
    email-verification.service.ts
    password-management.service.ts
    services/
      password.service.ts       Argon2id hashing
      access-token.service.ts   Issues and verifies JWTs
      session.service.ts        Sessions and refresh token rotation
      email-token.service.ts    Tokens sent by email
      account-email.service.ts  Messages about an account
      auth-cleanup.service.ts   Deletes ended sessions and expired tokens
      refresh-cookie.service.ts Cookie name and attributes
    guards/
      access-token.guard.ts     Applies to the whole application
      csrf.guard.ts             Refresh and sign-out
      rate-limit.guard.ts       Limits for endpoints that can be abused
      verified-email.guard.ts   For endpoints that need a verified address
    decorators/                 Public and CurrentUser
```

### Protecting endpoints

Every endpoint requires an access token by default. A new controller needs no guard. Mark exceptions with `@Public()`, and read the account with `@CurrentUser()`:

```ts
@Get('example')
getExample(@CurrentUser() user: AuthenticatedUser) {
  return this.examples.findFor(user.id);
}
```

`AuthenticatedUser` contains the account ID and the session ID. It has no role, because roles belong to a workspace and must be read from the database for each request.

Run serious changes inside `ReauthenticationService.withPassword`, as [deleting a workspace](backend.md#deleting-and-transferring) does. It checks the password of the signed-in user again and keeps it from changing until the transaction ends.

Add `@RequireVerifiedEmail()` to endpoints that need a verified address. It reads the database, so a verification takes effect at once.

## Endpoints

All paths start with `/api/v1/auth`.

| Endpoint                    | Authentication                 | Success | Purpose                                              |
| --------------------------- | ------------------------------ | ------- | ---------------------------------------------------- |
| `POST /register`            | None                           | 202     | Create an account and send a verification email      |
| `POST /verify-email`        | Token from an email            | 200     | Verify the address                                   |
| `POST /resend-verification` | None                           | 202     | Request another verification email                   |
| `POST /confirm-email`       | Access token                   | 202     | Request a link that proves a verified address again  |
| `POST /forgot-password`     | None                           | 202     | Request an email to reset the password               |
| `POST /reset-password`      | Token from an email            | 200     | Set a new password and end all sessions              |
| `POST /change-password`     | Access token, current password | 200     | Set a new password and end all sessions              |
| `POST /login`               | Email and password             | 200     | Start a session                                      |
| `POST /refresh`             | Cookie, CSRF header            | 200     | Get a new access token and replace the refresh token |
| `POST /logout`              | Cookie, CSRF header            | 204     | End the current session                              |
| `POST /logout-all`          | Access token                   | 204     | End all sessions of the user                         |
| `POST /logout-others`       | Access token                   | 200     | End all sessions of the user except the current one  |
| `GET /me`                   | Access token                   | 200     | Get the current account                              |
| `PATCH /me`                 | Access token                   | 200     | Change the own first and last name                   |
| `GET /sessions`             | Access token                   | 200     | List the active sessions and mark the current one    |
| `DELETE /sessions/:id`      | Access token                   | 204     | End one session of the user                          |

Errors have the [standard format](backend.md#errors). These codes are specific to authentication:

| Status | Code                       | Meaning                                                               |
| ------ | -------------------------- | --------------------------------------------------------------------- |
| 400    | `INVALID_TOKEN`            | The token from the email is unknown, used, replaced or expired        |
| 400    | `INVALID_CURRENT_PASSWORD` | The current password is wrong                                         |
| 400    | `PASSWORD_UNCHANGED`       | The new password is the current one                                   |
| 401    | `UNAUTHORIZED`             | The access token is missing, invalid or expired, or its session ended |
| 401    | `INVALID_CREDENTIALS`      | Unknown address or wrong password. The response does not say which    |
| 401    | `INVALID_REFRESH_TOKEN`    | The user must sign in again                                           |
| 403    | `CSRF_REJECTED`            | Untrusted origin or missing CSRF header                               |
| 403    | `EMAIL_NOT_VERIFIED`       | The endpoint needs a verified address                                 |
| 404    | `SESSION_NOT_FOUND`        | The user has no active session with this ID                           |
| 429    | `RATE_LIMITED`             | Too many attempts. `Retry-After` contains the seconds to wait         |

## Accounts and passwords

- **Email addresses** are trimmed and converted to lowercase. A unique index and the constraint `user_email_normalized` enforce this in the database, also for simultaneous registrations. Only ASCII addresses are accepted, because the lowercase form of other characters is ambiguous.
- **Passwords** have 15 to 128 characters. Every character is allowed and no composition is required. The API uses the password exactly as sent, without trimming or truncating it.
- **Hashes** use Argon2id with 19456 KiB of memory, two iterations and one thread. They are stored in `PasswordCredential`, apart from the account, so account queries cannot return them by accident.
- **Unknown accounts** cost the same hashing work at sign-in as existing ones, so the response time does not reveal them.

Registration gives the same response for new and taken addresses, and never changes an existing account. The [email guide](email.md#privacy-of-accounts) explains this.

`emailVerifiedAt` is the time of the first verification and never changes. `emailConfirmedAt` is the time of the latest one. It is empty for accounts that were verified before it existed, for which the first one counts. **A change of the address, once it exists, must reset both** and lock the account while it does.

An account proves nothing about its address until it is verified. Someone can register an address that belongs to another person. The owner can take over the account with a password reset, which ends all sessions of the other person.

### Password changes

`POST /change-password` requires the current password, so an access token alone is not enough. Changes and resets have the same effects:

- All sessions end, including the current one, and a change also removes the refresh cookie. The user signs in again.
- Outstanding reset links stop working.
- The account receives a [notice by email](email.md).

The password, the sessions and the tokens change in one transaction that locks the account. Signing in uses the same lock and confirms that the password it checked is still the current one. A sign-in or refresh at the same moment therefore cannot leave a session that was started with the old password.

A new password must differ from the current one. Older passwords are not stored and can be used again.

### The name

`PATCH /auth/me` takes `firstName` and `lastName`, with the rules of the registration: spaces at the ends are removed, and 1 to 100 characters of any script remain. The account comes from the access token. Every other field, such as `email` or `id`, answers 400. The response is the same profile as from `GET /auth/me`.

- Only the name changes. The address, its verification, the password, the memberships and all sessions stay. An unchanged name writes nothing.
- Names are read from the account wherever they are shown, so members, owners and invitations have the new one with their next request. `WorkspaceEvent` contains IDs and no names, so nothing in the history changes.

## Access tokens

The API signs access tokens with HMAC SHA-256 and accepts no other algorithm. It verifies the signature, expiration, issuer and audience. The claims are `sub` (account ID), `sid` (session ID), `iat`, `exp`, `iss` and `aud`. Tokens contain no personal data and no roles.

The API also checks on every request that the session is active. This costs one indexed query, and in return a revoked session loses access at once instead of after up to 15 minutes.

Changing `AUTH_JWT_SECRET` invalidates all access tokens. Sessions continue, because clients get new tokens with their refresh token.

## Refresh token rotation

A refresh token has 256 random bits. The database stores only its SHA-256 digest, so a copy of the database cannot be used to sign in.

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant DB as PostgreSQL
    Client->>API: POST /refresh with token A
    API->>DB: Mark A as consumed, if it is unused
    API->>DB: Store the digest of token B
    API->>Client: Access token, cookie with token B
    Note over Client,DB: Later, someone uses token A again
    Client->>API: POST /refresh with token A
    API->>DB: A is consumed, so revoke the session
    API->>Client: 401 INVALID_REFRESH_TOKEN
```

- Each token works once. PostgreSQL locks its row during the exchange, so only one of several simultaneous requests succeeds.
- A second use means that two parties have the token. The API cannot tell which one is legitimate, so it ends the session and logs a warning with the session ID. Other sessions of the user continue.
- The new token expires at the same time as the old one. Refreshing never extends a session beyond its absolute limit.
- There is no grace period for repeated tokens. [Frontend integration](#frontend-integration) describes what this means for clients.

## Sessions

Every sign-in creates a session, so a user can be signed in on several devices. A session is active until it expires or is revoked. All tokens depend on it, so revoking the session is enough to invalidate them.

- `lastActivityAt` is the time of the sign-in or of the latest refresh. Clients in use refresh at least every 15 minutes. Updating it on each request would add a write to every read.
- `userAgent` is the browser's own description at sign-in, limited to 256 printable ASCII characters. It is not verified, so display it as plain text. IP addresses are not stored.
- **Ending sessions.** The actions differ in what they end:

| Action                                          | Ends                                     | Password                                  |
| ----------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| `POST /logout`                                  | The current session                      | No                                        |
| `DELETE /sessions/:id`                          | One chosen session, also the current one | No                                        |
| `POST /logout-others`                           | All sessions except the current one      | No                                        |
| `POST /logout-all`                              | All sessions, also the current one       | No                                        |
| `POST /change-password`, `POST /reset-password` | All sessions, also the current one       | The current one, or a token from an email |

- **Cleanup.** Every API process deletes expired sessions once an hour, together with their tokens, and expired email tokens. Revoked sessions are kept for seven days for investigations. Consumed tokens stay until their session is deleted, because they are needed to detect reuse. The cleanup only saves space: ended sessions are rejected whether or not they have been deleted.

### Ending all other sessions

`POST /auth/logout-others` answers with the number of sessions that it ended, for example `{ "revokedSessions": 2 }`. The current session is the one in the verified access token. Clients cannot choose it, and a body has no effect.

- **Effect.** The other sessions are revoked in the database. Their access tokens fail with the next request, because each request checks the session, and their refresh tokens fail too. A request that passed the check just before may still finish.
- **Order.** The change runs in a transaction that locks the account, like signing in and changing the password. A sign-in that finishes before is ended, and one that finishes afterwards stays, because somebody has proven the password again.
- **Two sessions at once.** The API checks again under the lock that the asking session is active. If two sessions end all others at the same time, one of them stays and the other one gets 401. They never end each other.
- **A refresh at the same moment** either fails, or returns a token that no longer works.
- **Repeating** is safe and answers 0 when nothing is left.
- **No password.** It takes access away and gives none. Every session could already be ended one by one, or all together, without it. Somebody who has stolen a session could sign the owner out with either, and the owner can sign in again. A password would only slow down the person who reacts to a lost device. A change of the password remains the answer if somebody may know it.

## Cookie

| Attribute  | Value                                            | Reason                                                            |
| ---------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| Name       | `nodewatch_refresh`, with `__Secure-` over HTTPS | Browsers accept the prefix only from HTTPS responses              |
| `HttpOnly` | Always                                           | Scripts cannot read the token                                     |
| `Secure`   | Always in production                             | The token is sent over HTTPS only                                 |
| `SameSite` | `Lax`                                            | Other sites cannot send the cookie with `POST` requests           |
| `Path`     | `/api/v1/auth`                                   | Other endpoints never receive the token                           |
| `Max-Age`  | Remaining lifetime of the session                |                                                                   |
| `Domain`   | Not set                                          | Only the host that set the cookie receives it, not its subdomains |

The web application and the API must be on the same site, for example `app.example.com` and `api.example.com`. The cookie does not work between unrelated domains.

## CSRF protection

Browsers attach the cookie by themselves, so `POST /refresh` and `POST /logout` need proof that the request comes from the application. Both conditions apply:

1. The `Origin` header is one of the trusted origins: those in `CORS_ORIGIN` and, outside production, the local Swagger page. A missing `Origin` is rejected.
2. The header `X-CSRF-Protection: 1` is present. Other sites cannot add it, because the browser first asks the API for permission through CORS.

`SameSite=Lax` alone is not sufficient, because it allows requests from every subdomain and port of the same site. Endpoints that use the `Authorization` header need no such protection, because browsers never add that header by themselves. Sign-in accepts only JSON, which other sites cannot send without CORS permission.

CORS allows credentials for the configured origins only. A wildcard is rejected at startup.

## Rate limits

The window is 15 minutes (`AUTH_RATE_LIMIT_WINDOW_SECONDS`, 900). It is not a fixed quarter of an hour: each attempt counts for 15 minutes from its own time. The first attempt above the limit starts a block of another 15 minutes, and further ones do not extend it. Afterwards the counter begins at zero. The answer is 429, and `Retry-After` contains the remaining seconds. Accounts are never locked permanently.

| Endpoint                                | Limit per window                                                      |
| --------------------------------------- | --------------------------------------------------------------------- |
| Register                                | 10 per IP address                                                     |
| Login                                   | 50 per IP address and 10 per account                                  |
| Refresh                                 | 300 per IP address, for offices behind one address                    |
| Resend verification, forgot password    | 20 per IP address and 5 per address, whether or not it has an account |
| Verify email, reset password            | 30 per IP address                                                     |
| Change password                         | 10 per account                                                        |
| Change the name, end all other sessions | 30 per account                                                        |

Each endpoint counts separately. Limits for IPv6 clients apply to their network. The limit per account counts successful attempts too. It stops attacks that use many addresses, but it also lets an attacker block sign-in or recovery for a known account for one window. Existing sessions are not affected.

The counters are kept in the memory of the process. A restart resets them, and with several API processes each one counts separately, so the effective limit is multiplied. A shared store is needed before running more than one.

Behind a reverse proxy, set `API_TRUSTED_PROXY_HOPS` to the number of proxies. Otherwise all clients share the address of the proxy and its limit. Do not set it without a proxy, because clients could then choose their own address.

## Configuration

`npm run api:setup` writes a random `AUTH_JWT_SECRET` to `apps/api/.env`. `dev:api` runs it automatically. It never changes an existing value and does not print the secret. The [backend guide](backend.md#configuration) and the [email guide](email.md#configuration) describe the other settings.

| Variable                         | Default                                 | Purpose                                                                  |
| -------------------------------- | --------------------------------------- | ------------------------------------------------------------------------ |
| `AUTH_JWT_SECRET`                | None, required                          | Signs access tokens. At least 32 random characters                       |
| `AUTH_JWT_ISSUER`                | `nodewatch-api`                         | `iss` claim. Use a different value in each environment                   |
| `AUTH_JWT_AUDIENCE`              | `nodewatch`                             | `aud` claim                                                              |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS`  | `900`                                   | Lifetime of access tokens, 60 to 3600                                    |
| `AUTH_SESSION_TTL_DAYS`          | `30`                                    | Absolute lifetime of new sessions, 1 to 365                              |
| `AUTH_COOKIE_SECURE`             | `true` in production, otherwise `false` | `Secure` attribute. `false` is rejected in production                    |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `900`                                   | Window for all limits                                                    |
| `AUTH_REGISTER_LIMIT_PER_IP`     | `10`                                    | Registrations                                                            |
| `AUTH_LOGIN_LIMIT_PER_IP`        | `50`                                    | Sign-in attempts                                                         |
| `AUTH_LOGIN_LIMIT_PER_ACCOUNT`   | `10`                                    | Sign-in attempts                                                         |
| `AUTH_REFRESH_LIMIT_PER_IP`      | `300`                                   | Refresh requests                                                         |
| `AUTH_EMAIL_LIMIT_PER_IP`        | `20`                                    | Requests for a verification or reset email                               |
| `AUTH_EMAIL_LIMIT_PER_ACCOUNT`   | `5`                                     | Requests for a verification or reset email                               |
| `AUTH_TOKEN_LIMIT_PER_IP`        | `30`                                    | Attempts to use a token from an email                                    |
| `AUTH_PASSWORD_CHANGE_LIMIT`     | `10`                                    | Password changes per account                                             |
| `AUTH_ACCOUNT_CHANGE_LIMIT`      | `30`                                    | Changes of the name, and requests to end all other sessions, per account |
| `AUTH_REAUTHENTICATION_LIMIT`    | `10`                                    | Passwords entered again before serious changes, per account              |

To create a secret for a deployment, run:

```sh
node -p "require('node:crypto').randomBytes(48).toString('base64url')"
```

## Frontend integration

The [frontend authentication guide](frontend-authentication.md) describes how the web application follows these rules. They apply to every browser client.

- Keep the access token in memory only. Do not store either token in `localStorage` or `sessionStorage`.
- Send `credentials: 'include'` with all requests to `/auth`, including sign-in. Otherwise the browser ignores the cookie.
- Get a new access token when the page loads, and shortly before the current one expires.
- After a 401 with `UNAUTHORIZED`, refresh once and repeat the request. After `INVALID_REFRESH_TOKEN`, the user must sign in again.
- **Never send two refresh requests at the same time.** The second one would use a consumed token and end the session. Tabs share the cookie, so a shared promise in one tab is not enough. Use a lock across tabs, such as `navigator.locks`, and hold it for sign-in and sign-out too.
- If the connection breaks before the response arrives, the browser may keep the consumed token, and the next refresh ends the session. The user then has to sign in again. After a 503 with `DATABASE_UNAVAILABLE`, the token is still valid and the request can be repeated.
- In development, open the application at `http://localhost:5173` and call the API at `http://localhost:3000`. Browsers treat `localhost` and `127.0.0.1` as different sites.

## Swagger

1. Run `npm run dev:api` and open `http://localhost:3000/docs`.
2. Execute `POST /auth/register` with invented data, then `POST /auth/login`.
3. Copy `accessToken` from the response, select **Authorize** and paste it without the word `Bearer`.
4. Execute `GET /auth/me` and `GET /auth/sessions`.
5. Execute `POST /auth/refresh`. The browser sends the cookie, and the page fills in the CSRF header.
6. Execute `POST /auth/logout`. After that, `GET /auth/me` answers 401.

If you open the page under an address other than `localhost` or `127.0.0.1`, add its origin to `CORS_ORIGIN`. These steps write to the development database. The [email guide](email.md#swagger) continues with verification and password recovery.

## Tests

`npm run test:api` checks configuration, validation, CSRF protection and rate limits without a database. `npm run test:api:e2e` checks the complete flows on a disposable PostgreSQL server, including simultaneous requests, token reuse, password changes during sign-in and the content of the logs.
