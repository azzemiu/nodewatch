# Frontend

The web application in `apps/web` is built with React 19, Vite 8 and Tailwind CSS 4. It currently contains the technical foundation, session management, the landing page, a page that shows whether the API and its database can be reached, pages for registration, email verification, sign-in and password recovery, and the frame of the application with its workspaces, members, invitations and settings. Monitoring, incidents, assets and tasks have no pages yet. The [application guide](application.md) describes everything behind the sign-in. The [frontend authentication guide](frontend-authentication.md) describes sessions, protected requests and route guards.

## Quick start

```sh
npm run db:up
npm run dev:api
```

In a second terminal:

```sh
npm run dev:web
```

Open `http://localhost:5173`. No configuration is needed.

## Commands

| Command                 | Purpose                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `npm run dev:web`       | Start the development server                                                       |
| `npm run build:web`     | Check the types and write the production files to `apps/web/dist`                  |
| `npm run preview:web`   | Serve the production files at the same address. Run `build:web` first              |
| `npm run test:web`      | Run the tests. They need no API                                                    |
| `npm run typecheck:web` | Check the types only                                                               |
| `npm run test:web:e2e`  | Test the production build with the real API. See [browser tests](browser-tests.md) |

`npm run check` includes the formatting, lint, types and tests of the frontend.

The development and preview servers always use `http://localhost:5173` and stop if the port is taken. The API accepts browser requests from this origin only. Do not open `http://127.0.0.1:5173`, which is a different site for the refresh cookie.

## Routes

| Path                      | Page                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `/`                       | [Landing page](landing-page.md)                                                                                |
| `/status`                 | State of the API and the database                                                                              |
| `/login`                  | Sign in. Users who are signed in are led on                                                                    |
| `/register`               | [Create an account](frontend-authentication.md#registration). Same rule for signed-in users                    |
| `/verify-email`           | [Verify an address](frontend-authentication.md#email-verification) with the link from the email. For everybody |
| `/forgot-password`        | [Ask for a link](frontend-authentication.md#password-recovery) to choose a new password. For everybody         |
| `/reset-password`         | Choose a new password with the link from the email. For everybody                                              |
| `/invite`                 | [Answer an invitation](members-and-invitations.md#with-the-link) with the link from the email. For everybody   |
| `/app/…`                  | [Start page, list of workspaces, creation and account](application.md#addresses). Need a session               |
| `/w/:workspaceId`         | [Overview of a workspace](application.md#the-open-workspace). Needs a session and a membership                 |
| `/w/:workspaceId/members` | [Members and invitations](members-and-invitations.md). Same rule                                               |
| `/dev/ui`                 | [Showcase](design-system.md#showcase) of the components. Only in development                                   |
| `/dev/auth`               | [Preview](design-references.md#authentication) of the forms and their results. Only in development             |
| `/dev/concepts`           | [Prototypes](design-system.md#application-concepts) for the design of the application. Only in development     |
| Other                     | Page not found                                                                                                 |

## Structure

```text
apps/web/
  index.html           Loads the theme script, then the application
  public/              Files that are served unchanged
  src/
    main.tsx           Starts the application
    app/
      providers/       Error boundary, query client and their order
      router/          Route table and the error page of routes
    layouts/           Frames around pages, such as the header
    pages/             One component per route. Sets the title and arranges features
    features/          Everything that belongs to one topic: components, requests, texts
      auth/            Provider, account actions, route guards and forms
      workspaces/      Form, switcher, list and deleted workspaces
      workspace-settings/  Name, roles and deletion of a workspace
      members/         List, details and changes of members
      invitations/     Inviting, and answering invitations
      landing/         Sections of the start page, one folder each, and the shared scenario
      system-status/
      theme/           Theme, density and sidebar
    components/
      form/            Field, message and button of the forms
      ui/              Basic elements without knowledge of the product, from shadcn/ui
      shared/          Composed elements that several pages use
    lib/               Configuration, API client, session, workspaces and helpers
    styles/            Tailwind CSS and design tokens
    dev/               Showcase and previews, not part of builds
    test/              Test setup and mocks
```

- Dependencies point in one direction: `app` → `layouts` and `pages` → `features` → `components` → `lib`. A feature does not import another feature. Move shared parts to `components` or `lib`.
- Start inside the feature. Move code out when a second place needs it.
- `@/` stands for `src/`. Use relative imports within a directory. Imports have no file extension.
- Tests are next to the code they cover.
- ESLint rejects imports of the database package, other applications and server libraries. It also rejects imports against the direction above, between features, and of `src/dev` outside of the route table. Tests are free, because they put several layers together. ESLint also checks the rules of React Hooks.

## Routing

`src/app/router/routes.tsx` contains the route table for React Router. Each area is a layout route with its pages as children. `PublicLayout` is the frame for public pages, `AuthLayout` for the pages around an account and `AppLayout` for signed-in users. The last two contain [guards](frontend-authentication.md#route-protection). `WorkspaceLayout` is inside `AppLayout` and loads the workspace of its pages. `WorkspaceSettingsLayout` and `AccountLayout` add the links between the pages of the [settings](settings.md).

- **Errors.** An error in a page replaces only the page, and the header stays. An error in the layout replaces the layout. The error boundary in `AppProviders` covers everything else. Users see a general message, and the details go to the browser console.
- **Code splitting.** Pages load on demand with `lazy`. Only the not-found page is part of the first file. For `/`, the build adds `start.js`, which loads the start page at the same time as the application (`config/preload-start-page.ts`).
- **One copy of each Radix package.** The database tools need older versions, so npm installs dozens of equal copies of the newer ones. `config/share-radix.ts` puts each version into the build once, which saves about 70 kB on the page of the members.
- **The framework in a file of its own.** React and the router are 313 kB, 98 kB compressed, and change only with their updates (`codeSplitting` in `vite.config.ts`). After a release that changes only the application, browsers load 34 kB again instead of 165 kB. A first visit loads about as much as before, 166 kB. On a slow connection, the start page appears after the same time.
- **Header.** `PublicHeader` has a variant with links for the start page, which marks the section that is read (`useCurrentSection`). All other public pages have a plain one. It offers "Sign in" and "Get started", or "Open app" if this tab already knows the user. It never asks the API.
- **Focus.** After a navigation, the layout (`useFocusOnNavigation`) moves the focus to the new page, or to the section that the address names after `#`. Such a section needs `tabIndex={-1}`. This also works when somebody changes the address by hand. It happens before the page is visible, so it never takes the focus from somebody who already types. Set the title of each page with `usePageTitle`.

## API requests

Import `api` from `@/lib/api/api` for public endpoints, and `protectedApi` from `@/lib/auth/auth` for all others. They have the same methods. Nothing else calls `fetch`.

```ts
const itemSchema = z.object({ id: z.string() }) satisfies z.ZodType<ItemResponse>;

const item = await protectedApi.get(`/items/${encodeURIComponent(id)}`, {
  schema: itemSchema,
  signal,
});
await protectedApi.delete(`/items/${encodeURIComponent(id)}`);
```

- Paths are relative to `VITE_API_URL`, which contains the version. The client rejects paths that lead out of it and follows no redirects, so credentials never reach another server. Pass query parameters with `query`.
- The schema checks the response and determines its type. `satisfies` makes the compiler compare it with the contract in `@nodewatch/shared`. Without a schema, the content is ignored.
- Pass the `signal` of a query, so that leaving a page cancels its requests.
- Requests end after 15 seconds, unless `timeoutMs` says otherwise.
- `credentials: 'include'` is needed only for endpoints that use the refresh cookie.

Failures are an `ApiError`, or a `SessionEndedError` when the user is not signed in. `describeError` from `@/lib/describe-error` returns a text for users.

| `kind`             | Meaning                                                                       |
| ------------------ | ----------------------------------------------------------------------------- |
| `http`             | The API answered with an error. See `status`, `code` and `fieldErrors`        |
| `network`          | No connection. Browsers do not say whether the API is down or CORS blocked it |
| `timeout`          | No complete response in time                                                  |
| `invalid-response` | The content does not match the schema                                         |

Use `code` for decisions, because messages can change. `requestId` finds the request in the API logs, and `retryAfterSeconds` contains the waiting time after a 429. Cancellations are not an `ApiError`.

`api` never repeats a request, and `protectedApi` does so once after renewing an expired token. Queries repeat a failed request up to two times, but only after a connection failure, a timeout or a 502, 503 or 504. Mutations are never repeated, because the first attempt may have succeeded.

## State

| Kind                                             | Place                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| Data from the API                                | TanStack Query. Do not copy it elsewhere                              |
| Whether the user is signed in                    | `useAuth`. The profile is API data                                    |
| State of one component                           | `useState`                                                            |
| State that many components need, seldom changing | React context, as for the theme                                       |
| Filters and selections worth sharing             | The URL, except text that can be private, such as a search for people |
| The open workspace                               | The URL, and nowhere else                                             |

`localStorage` contains the theme, the density, the width of the sidebar, the IDs of the last workspace and its user, and the [time of a running refresh](frontend-authentication.md). Never store tokens, names, roles or other personal data there.

## Configuration

| Variable        | Default                        | Purpose                                         |
| --------------- | ------------------------------ | ----------------------------------------------- |
| `VITE_API_URL`  | `http://localhost:3000/api/v1` | Base URL of the API with its version            |
| `VITE_APP_NAME` | `Nodewatch`                    | Name in the tab title. The logo does not change |

To change a value, copy `apps/web/.env.example` to `apps/web/.env` or set the variable in the shell. The development server and the build stop when a value is invalid.

These values become part of the public JavaScript files. Never add secrets. They are fixed at build time, so every environment needs its own build:

```sh
VITE_API_URL=https://api.example.com/api/v1 npm run build:web
```

In PowerShell, set `$env:VITE_API_URL` first. Without the variable, the build uses the local API and prints a notice.

## Hosting

`apps/web/dist` contains static files. The server must answer unknown paths with `index.html`, or `/status` fails after a reload. It should not log query strings, because the links in emails contain tokens. The build works with a Content Security Policy without `unsafe-eval`, because `lib/zod-without-eval.ts` stops Zod from compiling code. Import that file first in every entry point. This policy was tested: `default-src 'self'`, `connect-src` with the API, `style-src 'self' 'unsafe-inline'`, and `data:` for images and fonts. The API must list the origin of the application in `CORS_ORIGIN`, and both must be on the same site.

## Theme and styles

The [design system guide](design-system.md) describes colors, typography, components, themes and accessibility, and how to add components.

## Status page

The page asks `GET /health` first and then `GET /health/ready`. It checks every 30 seconds while it is visible, and at once when it becomes visible again. Checks do not overlap.

| Situation                              | Overall     | API                 | PostgreSQL  |
| -------------------------------------- | ----------- | ------------------- | ----------- |
| Both answer                            | Operational | Available           | Connected   |
| `DATABASE_UNAVAILABLE`                 | Degraded    | Available           | Unavailable |
| Another failure of the readiness check | Degraded    | Available           | Unknown     |
| No connection                          | Unavailable | Unreachable         | Unknown     |
| No answer within six seconds           | Unavailable | Timed out           | Unknown     |
| Another service or an error answers    | Unavailable | Unexpected response | Unknown     |

A failed check replaces the previous status. Only the time of the last successful check is kept, until the application is reloaded or the page has been closed for five minutes. The link to the API documentation exists in development only.

## Tests

The tests use Vitest, jsdom and React Testing Library. `mockFetch` in `src/test/mock-api.ts` replaces the network. Find elements by role and text, as users do. On large pages, wait for the title with `findTitle` instead, because each query by role reads the whole page, which is slow when the computer is busy. Wait for what a test checks, and do not assume that it is there when the title is. jsdom has no layout, so check layouts and colors in a browser. The [browser tests](browser-tests.md) cover the real API.
