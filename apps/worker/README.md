# @nodewatch/worker

**Planned.** This workspace has no source code yet.

It will contain the background process that claims scheduled runs from PostgreSQL, performs HTTP checks, records results and detects stale monitors. The [incident flow](../../docs/architecture.md#first-outage) defines its behavior.

- Decide state transitions with rules from `@nodewatch/domain`, shared with the API.
- Extend `@nodewatch/config/tsconfig/node.json`.
