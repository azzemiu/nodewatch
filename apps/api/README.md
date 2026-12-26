# @nodewatch/api

The NestJS REST API. It contains the technical foundation, authentication and health endpoints. Workspaces and WebSocket subscriptions are planned.

The [backend guide](../../docs/backend.md) describes its structure, configuration and commands. The [authentication guide](../../docs/authentication.md) describes accounts and sessions.

- Verify membership and role on every request and subscription, as described in [Workspaces and permissions](../../docs/workspaces.md).
- Keep controllers thin. Business rules belong in `@nodewatch/domain`.
