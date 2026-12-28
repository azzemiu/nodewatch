# @nodewatch/api

The NestJS REST API. It contains the technical foundation, authentication, health endpoints, and the management of workspaces, their members and invitations. WebSocket subscriptions are planned.

The [backend guide](../../docs/backend.md) describes its structure, configuration and commands. The [authentication guide](../../docs/authentication.md) describes accounts and sessions.

- Verify membership and role on every request and subscription, as described in [protecting endpoints of a workspace](../../docs/backend.md#protecting-endpoints-of-a-workspace).
- Keep controllers thin. Business rules belong in `@nodewatch/domain`.
