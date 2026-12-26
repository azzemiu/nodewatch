# @nodewatch/api

**Planned.** This workspace has no source code yet.

It will contain the NestJS application: authentication, workspace membership and role checks, REST endpoints and WebSocket subscriptions.

- Verify membership and role on every request and subscription, as described in [Workspaces and permissions](../../docs/workspaces.md).
- Keep controllers thin. Business rules belong in `@nodewatch/domain`.
- Extend `@nodewatch/config/tsconfig/nest.json`.
