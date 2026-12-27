# Email

The API sends three messages: a link to verify an address, a link to reset a password, and a notice after a password has changed. In development, [Mailpit](https://mailpit.axllent.org) receives all of them and shows them in the browser. Nothing leaves the machine.

## Quick start

```sh
npm run db:up
npm run db:deploy
npm run mail:up
npm run dev:api
```

| Address                      | Purpose                                  |
| ---------------------------- | ---------------------------------------- |
| `http://localhost:8025`      | Mailpit inbox                            |
| `127.0.0.1:1025`             | SMTP server, without encryption          |
| `http://localhost:3000/docs` | Swagger, to try the [workflow](#swagger) |

## Architecture

```text
apps/api/src/
  common/background/
    background-tasks.service.ts     Runs work after the response
  modules/
    mail/
      mail.service.ts               SMTP transport and repeated attempts
      branding.ts                   Logo that is attached to every message
      assets/                       Image file of the logo
      templates/                    Content, HTML and plain text
    auth/
      account.controller.ts         Endpoints
      email-verification.service.ts Verification and resending
      password-management.service.ts Reset and change
      services/
        email-token.service.ts      Creates, consumes and revokes tokens
        account-email.service.ts    Chooses the template and builds the link
```

`MailService` knows nothing about accounts, and templates know nothing about SMTP. To add a message, write a template that calls `renderEmail`, and send it from a service.

## Templates

- Every message has an HTML and a plain-text version with the same content. The HTML uses tables and inline styles and is at most 600 pixels wide.
- Messages contain no scripts, tracking or remote content. The only image is the attached logo.
- The `html` tag escapes every inserted value. Use it for all markup.
- Anyone can register someone else's address with any name. The greeting therefore uses a name only if it consists of letters, spaces, hyphens and apostrophes. Otherwise a name could carry a link or an advertisement.

### Logo

The shared layout shows the [Nodewatch logo](branding.md) above every message, so templates do not deal with it.

- The image is part of the message. The HTML refers to it with `cid:` and its Content-ID. An image from a server would tell its operator who opens which message.
- `MailService` attaches this file and nothing else. It reads the file at startup from its own module, so the content is a buffer, and the transport still has `disableFileAccess` and `disableUrlAccess`.
- If the client shows no images, the alternative text "Nodewatch" appears in a similar style.
- `nest build` and `nest start` copy the file to `dist`, as `nest-cli.json` says. The API does not start without it.

## Tokens

| Purpose        | Table                    | Lifetime   | Link                             |
| -------------- | ------------------------ | ---------- | -------------------------------- |
| Verify address | `EmailVerificationToken` | 24 hours   | `APP_URL/verify-email?token=…`   |
| Reset password | `PasswordResetToken`     | 30 minutes | `APP_URL/reset-password?token=…` |

- A token has 256 random bits. The database stores only its SHA-256 digest. The token itself appears only in the email.
- Each purpose has its own table, so a token never works for the other one.
- A token works once. A new one revokes the older ones for the same purpose. Unknown, used, replaced and expired tokens all get the same error, `INVALID_TOKEN`.
- Operations that use tokens or depend on the password lock the account first. Of several simultaneous requests with one token, one succeeds.
- Links start with `APP_URL`. The API never derives them from request headers, which an attacker could change.
- The hourly cleanup deletes expired tokens.

## Verification

1. `POST /auth/register` creates the account and sends a link.
2. The web application reads the token from the link and sends it to `POST /auth/verify-email`. Opening the link alone changes nothing, because mail scanners open links too.
3. The API sets `emailVerifiedAt`.

`POST /auth/resend-verification` sends another link. Accounts that existed before this feature use it too. They were not marked as verified.

Users can sign in without a verified address. To require one, add `@RequireVerifiedEmail()` to an endpoint. It answers 403 with `EMAIL_NOT_VERIFIED`. No endpoint uses it yet. It is meant for creating workspaces and accepting invitations.

## Password recovery

1. `POST /auth/forgot-password` sends a link if the account exists. The password and the sessions stay as they are.
2. `POST /auth/reset-password` sets the new password, ends all sessions and sends a notice. The user then signs in with the new password.

A signed-in user can also use `POST /auth/change-password`. The [authentication guide](authentication.md#password-changes) describes it.

## Privacy of accounts

Registration, resending and recovery give the same response whether or not an account exists. Tokens are created and messages are sent after the response, so its duration does not depend on them.

If someone registers an address that is taken, the API changes nothing and sends nothing. The response advises people with an account to sign in or reset their password.

One account receives at most one message of each kind per minute. Further requests are accepted and ignored. In addition, the [rate limits](authentication.md#rate-limits) apply.

## Delivery

- The database change is complete before a message is sent. A failing mail server therefore never affects an account or a response.
- After a temporary failure, the API tries again after one and after five seconds. It does not repeat permanent failures, such as a rejected recipient.
- On shutdown, the API waits up to ten seconds for pending messages.
- Logs contain the template name, the attempt and the SMTP error code. They never contain addresses, tokens or message texts.

There is no persistent queue. A message is lost when all attempts fail or when the process crashes. Users can request verification and reset links again. The notice about a changed password is not repeated. Watch the log for `Email could not be delivered`. A persistent queue is needed before messages become essential, for example for incident notifications.

"Sent" means that the SMTP server accepted the message. The API does not process bounces.

## Configuration

Set these variables in `apps/api/.env`. The defaults fit Mailpit.

| Variable                 | Default                               | Purpose                                                                    |
| ------------------------ | ------------------------------------- | -------------------------------------------------------------------------- |
| `APP_URL`                | `http://localhost:5173`               | Origin of the web application. Required in production, with HTTPS          |
| `MAIL_HOST`              | `127.0.0.1`                           | SMTP server. Required in production                                        |
| `MAIL_PORT`              | `1025`                                | In production 587, or 465 with `MAIL_SECURE=true`                          |
| `MAIL_SECURE`            | `false`                               | `true` uses TLS from the start. With `false`, production requires STARTTLS |
| `MAIL_USER`              | Empty                                 | Set together with `MAIL_PASSWORD`, or not at all                           |
| `MAIL_PASSWORD`          | Empty                                 | Never logged                                                               |
| `MAIL_FROM`              | `Nodewatch <noreply@nodewatch.local>` | Sender. Required in production                                             |
| `EMAIL_VERIFICATION_TTL` | `86400`                               | Lifetime of verification links in seconds, 300 to 604800                   |
| `PASSWORD_RESET_TTL`     | `1800`                                | Lifetime of reset links in seconds, 300 to 86400                           |
| `EMAIL_RESEND_COOLDOWN`  | `60`                                  | Seconds between two messages of the same kind to one account, 1 to 300     |

If you change `EMAIL_RESEND_COOLDOWN`, change `EMAIL_PAUSE_SECONDS` in the web application too.

No email provider is integrated or tested. For a deployment, any provider with an SMTP server should work. Set up SPF, DKIM and DMARC for the sender domain there.

## Mailpit

| Command               | Purpose                                      |
| --------------------- | -------------------------------------------- |
| `npm run mail:up`     | Start Mailpit and wait until it is healthy   |
| `npm run mail:stop`   | Stop it                                      |
| `npm run mail:status` | Show the container, its health and its ports |
| `npm run mail:logs`   | Show the last 100 log lines                  |

These commands do not affect PostgreSQL, and the `db:` commands do not affect Mailpit. If Mailpit is running, `db:down` keeps the shared network and says that it is still in use.

Mailpit is for development only. It is reachable from this machine only, and relaying and forwarding are not configured. It keeps up to 500 messages until the container is replaced or stopped. The messages contain working links, so treat them like credentials while they are valid.

If a port is taken, set `MAILPIT_SMTP_PORT` or `MAILPIT_WEB_PORT` in `packages/db/.env`, which Docker Compose reads, and run `npm run mail:up`. After changing the SMTP port, set the same value as `MAIL_PORT` in `apps/api/.env`.

## Swagger

No web application is needed. These steps write to the development database.

1. Start everything as described in the [quick start](#quick-start) and open `http://localhost:3000/docs`.
2. Execute `POST /auth/register` with an invented address such as `alex@example.com`.
3. Open `http://localhost:8025` and select the message. Copy the part of the link after `token=`. If the web application runs, you can open the link instead of the next step.
4. Execute `POST /auth/verify-email` with the token. A second attempt answers 400.
5. Execute `POST /auth/login` and authorize as described in the [authentication guide](authentication.md#swagger). `GET /auth/me` now shows `emailVerifiedAt`.
6. Execute `POST /auth/forgot-password`, open the link from the new message in the web application, or copy its token and execute `POST /auth/reset-password` with a new password of at least 15 characters.
7. `GET /auth/me` now answers 401. Sign in with the new password and authorize again.
8. Execute `POST /auth/change-password`. All sessions end, and a notice arrives in Mailpit.

To verify an account that already exists, start with `POST /auth/resend-verification`.

## Frontend integration

The web application has a page for every link:

| Path               | Task                                                                  |
| ------------------ | --------------------------------------------------------------------- |
| `/verify-email`    | [Verify an address](frontend-authentication.md#email-verification)    |
| `/reset-password`  | [Choose a new password](frontend-authentication.md#password-recovery) |
| `/forgot-password` | Ask for a reset link. The notice about a changed password links to it |

- Take the token out of the address with `lib/link-token.ts`. The referrer policy in `index.html` covers all pages.
- Require a click before using a token, because some mail scanners run scripts.
- After `INVALID_TOKEN`, offer to request a new link.
- After a password change or reset, discard the access token and show the sign-in page.

## Tests

The tests use an SMTP server that runs inside the test process, so they need neither Mailpit nor a network. `npm run test:api` covers templates and delivery. `npm run test:api:e2e` covers the workflows, simultaneous requests, failures of the mail server and the content of the logs.
