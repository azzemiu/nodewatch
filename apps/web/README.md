# @nodewatch/web

The React web application. It contains the technical foundation, the design system, the start page, a system status page, session management and all pages around an account: signing in, registration, email verification and password recovery. Workspaces, equipment, incidents, the Kanban board and notifications are planned.

Run `npm run dev:web` from the repository root and open `http://localhost:5173`. The API must run at `http://localhost:3000`, or the status page reports it as unreachable.

- Read and change data through the API only. Do not import `@nodewatch/db`.
- Take request, response and event types from `@nodewatch/shared`.
- `.env.example` lists the settings. All of them are public.

The components can be seen at `http://localhost:5173/dev/ui`, which needs no API and exists in development only.

The [frontend guide](../../docs/frontend.md) describes the structure, conventions and tests, the [design system guide](../../docs/design-system.md) describes styles and components, and the [frontend authentication guide](../../docs/frontend-authentication.md) describes sessions and route guards.
