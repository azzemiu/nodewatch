# Frontend authentication

This guide describes how the web application signs users in and keeps them signed in. The [authentication guide](authentication.md) describes the API side. There are no pages for signing in or managing an account yet, only the parts they need.

## Architecture

| Part                          | Responsibility                                                         |
| ----------------------------- | ---------------------------------------------------------------------- |
| `lib/auth/auth-session.ts`    | Keeps the access token, refreshes it and sends protected requests      |
| `lib/auth/tab-coordinator.ts` | Lock and messages shared by the tabs of a browser                      |
| `lib/auth/auth-api.ts`        | Typed functions for all endpoints below `/auth`                        |
| `lib/auth/auth.ts`            | The one session of the application, and `protectedApi`                 |
| `lib/auth/use-auth.ts`        | `useAuth`, `useCurrentUser` and `useIsEmailVerified`, for all features |
| `features/auth/`              | Provider, account actions and route guards                             |
| `lib/describe-error.ts`       | Texts for users                                                        |

The access token exists only in a private field of `AuthSession`. Hooks and components cannot read it, and no browser storage contains it. The browser manages the refresh token in an HttpOnly cookie, which scripts cannot read.

## State

| `useAuth().status` | Meaning                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `initializing`     | It is not known yet whether there is a session                                                      |
| `authenticated`    | Signed in as `userId`. `problem` is set while the token cannot be renewed                           |
| `unauthenticated`  | Not signed in. `reason` is `signed-out`, `expired`, or missing if there was no session at the start |
| `unavailable`      | The API could not say whether there is a session. Show `problem` and offer `retry`                  |

The first component that uses `useAuth` restores the session. Pages without it, such as `/status`, send no authentication requests and work when authentication does not.

## Using it in pages

```tsx
const { data: user } = useCurrentUser();
const signIn = useSignIn();

const succeeded = await signIn.run({ email, password });
// signIn.isPending, describeError(signIn.error), getFieldErrors(signIn.error)
```

- **Requests.** Use `protectedApi` from `@/lib/auth/auth` for endpoints that need a user, and `api` for public ones. Both have the same methods.
- **Actions.** `features/auth/use-account-actions.ts` has a hook for each action: signing in and out, registration, verification, passwords and sessions. `run` never rejects and resolves to whether it succeeded. A second call joins a running one, so an effect in React StrictMode does not use an email token twice.
- **Secrets.** Do not use `useMutation` for passwords or email tokens, because its cache keeps the values. Pass passwords on unchanged, without trimming them.
- **Registration** does not sign in. Show its message, which is the same when the address is already registered.
- **Email links.** Pages for `/verify-email?token=…` and `/reset-password?token=…` should remove the token from the address after reading it.
- **Signing out** can fail. The user is then still signed in, because only the API can remove the cookie. Show the error.

### Private data

When a user signs out or changes, all queries and mutations are removed from the cache. Public queries need `meta: { isPublic: true }` to stay. `RequireSession` also rebuilds its pages when the user changes.

## Route protection

Guards are layout routes. They only guide the user, because the API checks every request.

```tsx
{
  element: <GuestOnly homePath="/home" />,
  children: [{ path: 'sign-in', element: <SignInPage /> }],
},
{
  element: <RequireSession signInPath="/sign-in" />,
  children: [
    { path: 'home', element: <HomePage /> },
    {
      element: <RequireVerifiedEmail verifyPath="/verify" />,
      children: [{ path: 'workspaces/new', element: <NewWorkspacePage /> }],
    },
  ],
},
```

- The route table does not use them yet, because the pages do not exist. Add a guard together with the pages it leads to.
- While the session is being restored, guards show `pending`, which is empty by default. No page flashes.
- `RequireSession` adds the wanted page as `returnTo`, except after the user signed out. `GuestOnly` leads there and ignores addresses of other sites.
- Use `RequireVerifiedEmail` only where the API uses `@RequireVerifiedEmail()`.

## Refreshing the access token

Each refresh token works once, and using it again [ends the session](authentication.md#refresh-token-rotation). This leads to the following rules.

- **When.** A visible tab refreshes a minute before the token expires, or after 80% of a short lifetime. A hidden tab does so when it becomes visible or needs to send a request.
- **After a 401.** A protected request that fails with `UNAUTHORIZED` waits for one refresh and is repeated once. This is safe for all methods, because the API checks the token before it does anything else. Requests that fail together share the refresh. Other errors and public requests never cause one.
- **Rejected token.** `INVALID_REFRESH_TOKEN` ends the session in the application.
- **Token not used.** After `DATABASE_UNAVAILABLE` or `RATE_LIMITED`, the application tries again after 30 seconds or the time in `Retry-After`.
- **Unknown outcome.** After a lost connection, a timeout or another server error, the token may have been used. The application does not refresh again until the user asks for it with `retry` or reloads the page. A user who is signed in stays so and can work until the access token expires.

## Tabs

All tabs share the cookie. The Web Lock `nodewatch-auth` therefore lets only one request at a time change it: signing in or out, refreshing, changing the password or revoking the current session. After waiting, a refresh checks whether it is still needed.

Tabs inform each other over a `BroadcastChannel` with the same name. Messages contain no tokens or personal data:

- `ended` contains the ID of the session. Tabs with this session sign out, and others ignore it.
- `changed` follows a sign-in. Other tabs refresh and learn who is signed in.

If a tab misses a message, its next refresh shows another account in the token. It then switches to that account. Running requests of the previous user are cancelled and never repeated for the new one.

**Fallback.** All supported browsers have both features, but Web Locks need HTTPS or `localhost`. Without them, only requests in the same tab wait for each other, and tokens are renewed only on demand and not by a timer. Two tabs that refresh in the same moment can then end the session. The user has to sign in again, and nothing else is lost.

## Errors

`describeError` returns a text for every error, including waiting times after `RATE_LIMITED`, and nothing after a cancellation. `getFieldErrors` returns the first problem of each field. `SessionEndedError` means that the user is not signed in or stopped being so during the request. The guards already react to it.

The texts do not reveal whether an address has an account. Never log errors together with form values.

## Tests

`npm run test:web` includes tests with a fake API, `src/test/fake-auth-server.ts`. It imitates single-use tokens, the shared cookie and network delays, and the tests fail if any token is used twice. Locks and channels are imitated too, because jsdom does not have them.

There is no automated test in a real browser. After changes to `lib/auth`, check with the real API and an isolated database that several tabs can be reloaded together, sign in and out together, and stay signed in when tokens expire. `AUTH_ACCESS_TOKEN_TTL_SECONDS=60` shortens the wait. Do not use the development database for this.

## Known limitations

- **Reloading during a refresh.** The browser normally finishes the request and stores the new cookie. If the reloaded page sends its refresh before the slow answer to the previous one arrives, the session ends and the user has to sign in again. The API has no grace period for this.
- **Signing in over an existing session** leaves the previous session active in the API until it expires or is revoked. `GuestOnly` prevents this in normal use.
- The application reads the account ID and session ID from the access token, so changes to the claims `sub` and `sid` must include it.
