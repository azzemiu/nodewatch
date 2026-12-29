# Frontend authentication

This guide describes how the web application signs users in and keeps them signed in. The [authentication guide](authentication.md) describes the API side. Users can register at `/register`, verify their address at `/verify-email`, sign in at `/login`, recover a forgotten password at `/forgot-password` and sign out in the menu of the account. Changing a known password has no page yet, only an action.

## Architecture

| Part                          | Responsibility                                                      |
| ----------------------------- | ------------------------------------------------------------------- |
| `lib/auth/auth-session.ts`    | Keeps the access token, refreshes it and sends protected requests   |
| `lib/auth/tab-coordinator.ts` | Lock and messages shared by the tabs of a browser                   |
| `lib/auth/auth-api.ts`        | Typed functions for all endpoints below `/auth`                     |
| `lib/auth/auth.ts`            | The one session of the application, and `protectedApi`              |
| `lib/auth/use-auth.ts`        | `useAuth`, `useIsKnownUser`, `useCurrentUser`, `useIsEmailVerified` |
| `features/auth/`              | Provider, account actions, route guards and forms                   |
| `components/form/`            | Field, message and button that all forms share                      |
| `lib/describe-error.ts`       | Texts for users                                                     |

The access token exists only in a private field of `AuthSession`. Hooks and components cannot read it, and no browser storage contains it. The browser manages the refresh token in an HttpOnly cookie, which scripts cannot read.

## State

| `useAuth().status` | Meaning                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `initializing`     | It is not known yet whether there is a session                                                      |
| `authenticated`    | Signed in as `userId`. `problem` is set while the token cannot be renewed                           |
| `unauthenticated`  | Not signed in. `reason` is `signed-out`, `expired`, or missing if there was no session at the start |
| `unavailable`      | The API could not say whether there is a session. Show `problem` and offer `retry`                  |

The first component that uses `useAuth` restores the session. Pages without it, such as `/status`, send no authentication requests and work when authentication does not. The start page uses `useIsKnownUser`, which reads the state and never starts the session. It therefore says "Sign in" after a reload, even if the browser has a session. `/login` then finds the session and leads on.

## Using it in pages

```tsx
const { data: user } = useCurrentUser();
const signIn = useSignIn();

const succeeded = await signIn.run({ email, password });
// signIn.isPending, describeError(signIn.error), getFieldErrors(signIn.error)
```

- **Requests.** Use `protectedApi` from `@/lib/auth/auth` for endpoints that need a user, and `api` for public ones. Both have the same methods.
- **Actions.** `features/auth/use-account-actions.ts` has a hook for each action: signing in and out, registration, verification, passwords and sessions. `run` never rejects and resolves to whether it succeeded. Changing the password uses [`useSeriousAction`](settings.md#serious-changes) and ends the session with the reason `password-changed`, for which the sign-in page has its own text. Other tabs only learn that the session ended. A second call joins a running one, so an effect in React StrictMode does not use an email token twice.
- **Secrets.** Do not use `useMutation` for passwords or email tokens, because its cache keeps the values. Pass passwords on unchanged, without trimming them.
- **Registration** does not sign in. See [below](#registration).
- **Email links.** `lib/link-token.ts` takes the token out of the address. See [below](#email-verification). `/invite` [uses it too](members-and-invitations.md#with-the-link).
- **Signing out** can fail. The user is then still signed in, because only the API can remove the cookie. Show the error, as `AccountCard` and `AppLayout` do, and never say that it worked.

### Forms

`SignInForm` checks the entries, shows the state it receives as props, and calls `onSubmit`. It sends nothing itself, so the preview at `/dev/auth` can use it too. `LoginPage` adds `useSignIn`, the title and the reason why somebody has to sign in again. The link to password recovery appears only with `forgotPasswordPath`. Follow the rules of the form in further ones:

- Passwords stay in the field and are read with `FormData` when the form is sent. They are never React state. This also covers fields that a password manager fills in without an event.
- Keep `name`, `id` and `autocomplete` of the fields. Password managers use them.
- Name problems after an attempt, not while somebody types. Remove them as soon as they are solved, and move the focus to the first.
- A rejected sign-in marks no field, because the API does not say which one is wrong.
- Start a page with `AuthHeading`, and give its other parts the class `auth-enter`. Use `FormField`, `PasswordField` and `SubmitButton`. They reserve the place for messages, so nothing moves when one appears.
- Errors of the whole form go below its last field, as `formError` of a field with `isLast`.
- Take their text from `useFailure`. After too many attempts, it counts down with the button, follows the clock also after the computer has slept, and removes the message when the time is over.
- Check addresses with `checkEmail` from `lib/check-email.ts`. It is the same in all forms.

### Registration

`RegisterPage` shows `RegisterForm` and, in its place, `RegistrationResult`.

1. The form checks the entries with `account-rules.ts`, which repeats the rules of the API: names of 1 to 100 characters in any script, an ASCII address of up to 254, and a password of 15 to 128 characters without further conditions. It counts characters like the API, so an emoji is one. Change both places together.
2. `useRegister` sends the request. Names and the address are trimmed, and the API makes the address lowercase. The password is sent as entered, and the confirmation is not sent.
3. After a 202, the page replaces its entry in the history with `{ acceptedAt }`, the time of the answer. The result therefore survives a reload and the back button, and nobody returns to the filled form. Opening the address again shows an empty form. Browsers differ there, so `lib/repeated-address.ts` removes the state before the router starts. `useKeepAcceptance` never interrupts somebody who has already clicked a link. The address is shown only until then, because the history contains no personal data. The form is gone, and the passwords with it.

**Privacy.** A 202 means only that the request was accepted. The API answers the same for a known address, changes nothing and sends nothing. The result says "If … can be registered" and is identical in both cases. Never add a message, a redirect or a state that depends on the difference.

**Messages.** Missing entries are named after an attempt, other mistakes when a field is left, and both disappear as soon as they are solved. If only the API rejects an entry, its field shows a text of ours, because the texts of the API are for developers.

**Password.** `PasswordRequirement` shows the one rule with a tick for each character. It measures the length and does not rate the password. Screen readers hear only when the length is reached. Both fields can be shown separately, and are hidden before sending.

`/login` and `/register` pass `returnTo` on to each other with `keepReturnTo`.

### Email verification

`VerifyEmailPage` belongs to the link in the email, `/verify-email?token=…`. It has no guard, because the link must work in any browser, with and without a session. `useEmailLink` gives it and the page for a new password their states.

1. `main.tsx` calls `takeLinkToken()` before the router starts. It replaces the entry in the history with `/verify-email` and keeps the token in a variable of `lib/link-token.ts`.
2. The page shows a button. Nothing is sent before somebody presses it, because programs that check emails open links too, and some run scripts.
3. `useVerifyEmail` sends the token once in the body of `POST /auth/verify-email`. A second click joins the running request.
4. After success or a rejection, the token is forgotten. After any other error it stays, so the same page can try again.
5. After success, the history keeps `{ acceptedAt }`, like after a registration. A reload then still says that it worked, instead of asking for the link again.

| Answer                              | Page                                                                |
| ----------------------------------- | ------------------------------------------------------------------- |
| 200                                 | "Email verified", with the way to `/login` or, if signed in, `/app` |
| `INVALID_TOKEN`, `VALIDATION_ERROR` | "This link doesn't work", with the form for a new link              |
| `RATE_LIMITED`                      | The button waits for the time in `Retry-After`                      |
| Other errors, no connection         | A message below the button, which can be pressed again              |
| No token, or after a reload         | "Open the link in your email", with the form for a new link         |

The API gives one answer for unknown, used, replaced and expired links, so there is one page for them. If an answer gets lost, the address may already be verified, and the next attempt is rejected. The page therefore also says what to do if the link was used before.

**Token.** It is never in the state of a component, a cache, browser storage, a message to other tabs or a log. `index.html` sets the referrer policy `strict-origin`, so no request names the full address, not even before the scripts run. The pages load nothing from other servers. The browser must send the token once to the server of the web application, because it is part of the link. That server should not log query strings.

**Another account.** The owner of the link can be somebody else than the signed-in user. Verifying never signs in and leaves the session alone. The page names the signed-in address and says if that one is not verified.

**Profile.** The API is asked again, and nothing is assumed:

- In the same tab, `useVerifyEmail` makes the profile out of date after every attempt.
- Other tabs load it when they become visible. While the address is not verified, `UnverifiedEmail` also does so when its window gets the focus, for two windows next to each other. There is no polling and no message between tabs.

### Requesting another email

`EmailRequestForm` is on the result of the registration, at `/app/account` and in place of the form for a workspace while the address is not verified, on `/verify-email` without a working link, and on both pages of `/forgot-password`. It asks for an address only if none is known. `useVerificationRequest` and `useRecoveryRequest` connect it to `POST /auth/resend-verification` and `POST /auth/forgot-password`. `useConfirmationRequest` uses `POST /auth/confirm-email` for users whose verified address needs a new proof, which [some invitations](members-and-invitations.md#without-the-link) require. `UnconfirmedEmail` shows it.

- **Same answer for everybody.** A 202 does not say whether there is an account, whether it is verified, or whether an email was sent. Neither does the text.
- **Pause.** The API silently ignores a second request of the same kind for an account within 60 seconds. It counts verification and recovery separately. The button therefore waits that long after each accepted request and after the registration. `EMAIL_PAUSE_SECONDS` in `account-rules.ts` must fit `EMAIL_RESEND_COOLDOWN` of the API. The pause only prevents useless requests. The limits of the API apply anyway.
- **Another address** can be sent at once, except while the API reports too many attempts.
- **Screen readers** hear the answer, but not the seconds. The name of the button stays the same.

### Password recovery

**Asking for a link.** `/forgot-password` shows `ForgotPasswordForm` and, after a 202, `RecoveryResult` in its place, like the registration. The history keeps only the time of the answer. The result is the same for all addresses and never says that an email was sent. The page has no guard, because the notice about a changed password links to it, and somebody else can be signed in with this browser.

**Choosing a password.** `/reset-password?token=…` treats the token like [the verification](#email-verification): it leaves the address first, exists only in `lib/link-token.ts`, and is used up only when the form is sent.

1. The form has the rules, the ticks and the confirmation of the registration, from `useNewPasswordForm` and `NewPasswordFields`. The confirmation is not sent, and the password is sent as entered.
2. `useResetPassword` sends `token` and `newPassword` once to `POST /auth/reset-password`. Nothing is repeated without the user.
3. After success, the fields and the token are gone. Nobody is signed in. The API sends the notice about the change.

| Answer                              | Page                                                              |
| ----------------------------------- | ----------------------------------------------------------------- |
| 200                                 | "Password updated", with the way to `/login`                      |
| `INVALID_TOKEN`                     | "This link doesn't work", with the way to `/forgot-password`      |
| `VALIDATION_ERROR` for the password | The form, with an error at the password                           |
| `RATE_LIMITED`                      | The form waits for the time in `Retry-After`                      |
| Other errors, no connection         | The form keeps the entries and can be sent again                  |
| No token, or after a reload         | "Open the link in your email", with the way to `/forgot-password` |

**Sessions.** A new password ends all sessions of the account in the API, and their access tokens fail at once. The link does not say whose it is, so the action asks for the session of this browser afterwards with `revalidate`:

- **Same account.** The session is over. The other tabs learn it by the message `ended` and lead to `/login`.
- **Another account.** It stays signed in. The page names it, because the new password belongs to somebody else. Only `useResetPassword` knows this, at the moment of the change. Somebody who signs in later is probably the owner.
- **Other browsers** notice it with their next request, at the latest when somebody returns to the tab.

If an answer gets lost, the password may already be changed. The next attempt is then rejected and asks for the session too, and the page also offers signing in.

### Private data

When a user signs out or changes, all queries and mutations are removed from the cache, and the [last workspace](application.md#the-open-workspace) from the storage. Public queries need `meta: { isPublic: true }` to stay. `RequireSession` also rebuilds its pages when the user changes.

## Route protection

Guards are layout routes. They only guide the user, because the API checks every request.

| Opened                                                 | Signed in                             | Not signed in                | No answer from the API             |
| ------------------------------------------------------ | ------------------------------------- | ---------------------------- | ---------------------------------- |
| `/login`, `/register`                                  | Leads to `returnTo`, otherwise `/app` | Form                         | Form                               |
| `/app/…`, `/w/…`                                       | Page                                  | Leads to `/login?returnTo=…` | Message with a button to try again |
| `/verify-email`, `/forgot-password`, `/reset-password` | Page                                  | Page                         | Page                               |
| Public                                                 | Page                                  | Page                         | Page                               |

This is how the guards are used, with an example for verified addresses, which no page needs yet:

```tsx
{
  element: <GuestOnly homePath="/app" />,
  children: [
    { path: 'login', element: <LoginPage /> },
    { path: 'register', element: <RegisterPage /> },
  ],
},
{
  element: <RequireSession signInPath="/login" />,
  children: [
    { path: 'app', element: <AppPage /> },
    {
      element: <RequireVerifiedEmail verifyPath="/verify" />,
      children: [{ path: 'workspaces/new', element: <NewWorkspacePage /> }],
    },
  ],
},
```

- Add a guard together with the pages it leads to.
- While the session is being restored, guards show `pending`. The routes use `SessionCheck`, which appears only after a moment. No page flashes.
- After signing in, the form stays until the next page is ready. Nothing waits for an animation.
- When the browser brings back a page as it was, for example with the back button, `RequireSession` checks the session again.
- `RequireSession` adds the wanted page as `returnTo`, except after the user signed out. `GuestOnly` leads there and ignores addresses of other sites.
- Use `RequireVerifiedEmail` only where the API uses `@RequireVerifiedEmail()`.

## Refreshing the access token

Each refresh token works once, and using it again [ends the session](authentication.md#refresh-token-rotation). This leads to the following rules.

- **When.** A visible tab refreshes a minute before the token expires, or after 80% of a short lifetime. A hidden tab does so when it becomes visible or needs to send a request.
- **After a 401.** A protected request that fails with `UNAUTHORIZED` waits for one refresh and is repeated once. This is safe for all methods, because the API checks the token before it does anything else. Requests that fail together share the refresh. Other errors and public requests never cause one.
- **Rejected token.** `INVALID_REFRESH_TOKEN` ends the session in the application.
- **Token not used.** After `DATABASE_UNAVAILABLE` or `RATE_LIMITED`, the application tries again after 30 seconds or the time in `Retry-After`.
- **Unknown outcome.** After a lost connection, a timeout or another server error, the token may have been used. The application does not refresh again until the user asks for it with `retry` or reloads the page. A user who is signed in stays so and can work until the access token expires.
- **Reloading meanwhile.** The browser finishes a refresh after its page has gone, but the lock of the page ends. `running-refresh.ts` therefore stores the time at which a refresh started, and nothing else. The next page waits until three seconds after that time before it sends the cookie, which is the new one by then.

## Tabs

All tabs share the cookie. The Web Lock `nodewatch-auth` therefore lets only one request at a time change it: signing in or out, refreshing, changing the password or revoking the current session. After waiting, a refresh checks whether it is still needed.

Tabs inform each other over a `BroadcastChannel` with the same name. Messages contain no tokens or personal data:

- `ended` contains the ID of the session. Tabs with this session sign out, and others ignore it.
- `changed` follows a sign-in. Other tabs refresh and learn who is signed in.
- `account` follows a new name or ended sessions. It says nothing about them. Other tabs load the account, the sessions and the members again.
- `missing` comes from a tab that opened and found no session. It cannot know which one ended, so signed-in tabs refresh once to check theirs.

If a tab misses a message, its next refresh shows another account in the token. It then switches to that account. Running requests of the previous user are cancelled and never repeated for the new one.

**Fallback.** All supported browsers have both features, but Web Locks need HTTPS or `localhost`. Without them, only requests in the same tab wait for each other, and tokens are renewed only on demand and not by a timer. Two tabs that refresh in the same moment can then end the session. The user has to sign in again, and nothing else is lost.

## Errors

`describeError` returns a text for every error, including waiting times after `RATE_LIMITED`, and nothing after a cancellation. `getFieldErrors` returns the first problem of each field. `SessionEndedError` means that the user is not signed in or stopped being so during the request. The guards already react to it.

The texts do not reveal whether an address has an account. Never log errors together with form values.

## Tests

`npm run test:web` includes tests with a fake API, `src/test/fake-auth-server.ts`. It imitates single-use tokens, the shared cookie and network delays, and the tests fail if any token is used twice. Locks and channels are imitated too, because jsdom does not have them.

`src/app/sign-in.test.tsx`, `register.test.tsx`, `verify-email.test.tsx` and `recovery.test.tsx` cover the pages with the real route table: redirects, errors, reloading, several tabs, signing out, registration, the tokens of the links, requests for another email, and the sessions after a new password.

The [browser tests](browser-tests.md) cover the most important journeys with the real API and emails, including tabs that reload together, sign out together and switch accounts. Run them after changes to `lib/auth`.

### Trying it by hand

1. Run `npm run db:up`, `npm run db:deploy`, `npm run mail:up`, `npm run dev:api` and, in another terminal, `npm run dev:web`.
2. Open `http://localhost:5173`, choose **Get started** and register an invented address, for example `sam@example.com`. This writes to the development database. The result asks you to check your email, and `http://localhost:8025` shows the message. Do not open its link yet.
3. Register the same address again with another password. The result is the same, no second message arrives, and the first password stays.
4. Choose **Go to sign in** and enter a wrong password first, then the right one. The start page asks you to verify the address first, which is correct.
5. Open the link from the message in another tab. The address bar shows no token. Choose **Verify email address**, then go back to the first tab, which now offers the form for a workspace. Open the link again. It does not work any more.
6. Register a second address. After a minute, choose **Resend verification email**. Only the link in the newer message works.
7. Stay signed in, open `/forgot-password` in another tab and enter your invented address. Open the link from the message, try a short password and two different ones, then choose a new one. The first tab leads to signing in, and only the new password works. A notice arrives. The link does not work again.
8. Reload the page. The account stays. Open `/login` in a second tab, which leads to `/app`.
9. Stop the API and sign out. The page says that this was not confirmed. Start the API again and sign out. Both tabs show the form.
10. Open `/app`. It leads to the form, and after signing in back to `/app`.

Ten attempts for one account within 15 minutes, including successful ones, lead to a waiting time, and so do ten registrations or five requests for an email to one address. Restarting the API ends it.

## Known limitations

- **The start page after a reload** says "Sign in" although the browser may have a session, because finding out needs a request. The link leads to the application without showing the form.
- **Reloading `/verify-email` or `/reset-password`** before using the link forgets the token on purpose. The link in the email still works.
- **Password managers** may ask which account a new password belongs to. The page does not know the address, because the API does not tell who owns a link.
- **Reloading during a very slow refresh.** If the answer takes longer than three seconds, the reloaded page sends the old cookie, which ends the session, and the user has to sign in again. The same happens after an answer that never arrives. Only the API can prevent this, for example by accepting the previous token of a session once more for a few seconds. That needs a decision, because it weakens the detection of stolen tokens in this time.
- **Signing in over an existing session** leaves the previous session active in the API until it expires or is revoked. `GuestOnly` prevents this in normal use.
- The application reads the account ID and session ID from the access token, so changes to the claims `sub` and `sid` must include it.
