# @nodewatch/web

The React web application. It contains the technical foundation, session management and a system status page. Sign-in pages, workspaces, equipment, incidents, the Kanban board and notifications are planned.

Run `npm run dev:web` from the repository root and open `http://localhost:5173`. The API must run at `http://localhost:3000`, or the status page reports it as unreachable.

- Read and change data through the API only. Do not import `@nodewatch/db`.
- Take request, response and event types from `@nodewatch/shared`.
- `.env.example` lists the settings. All of them are public.

The [frontend guide](../../docs/frontend.md) describes the structure, conventions and tests, and the [frontend authentication guide](../../docs/frontend-authentication.md) describes sessions and route guards.
