# Roadmap

Each phase must leave the repository in a working state, with tests and documentation for what it adds. The order of later phases may change.

## Implemented

### Database design

- Tenant-scoped Prisma schema with eight models
- Initial SQL migration with custom checks and partial unique indexes
- Constraint tests that run against an in-process PostgreSQL database

### Phase 01 — Project foundation

- npm workspaces for applications and packages
- Shared strict TypeScript presets, ESLint rules and Prettier formatting
- Import boundaries between workspaces
- Continuous integration for code quality on Linux and Windows

### Phase 01.2 — Prisma upgrade

- Prisma 7 with an explicit configuration file and environment loading
- Partial unique indexes declared in the Prisma schema
- Documented dependency overrides for known vulnerabilities

### Phase 02 — Local PostgreSQL

- Persistent PostgreSQL 17 service with Docker Compose
- Generated local credentials with one source for Compose and Prisma
- Integrity verification for CHECK constraints and partial indexes
- Integration tests on PostgreSQL, locally and in continuous integration

## Planned

1. **API foundation and access control.** Build a NestJS API for sign-in, workspace creation and membership checks. Test cross-workspace reads and writes.
2. **Web application.** Add the React workspace switcher, equipment registry and Kanban board.
3. **Monitoring worker.** Run scheduled HTTP checks against a controlled test service.
4. **Incident response.** Automate incident creation, task ownership, notifications and confirmed recovery.
5. **Live overview.** Add WebSocket updates and demonstrate an outage with two users.

## Later, when justified

- **Python agents** report host metrics after HTTP monitoring works end to end.
- **Redis** is added only after measuring a workload that needs a cache.
- **RabbitMQ** is added when separate consumers or delivery guarantees justify a broker. PostgreSQL claims scheduled runs until then.
- **AI services** can be evaluated once real incident records exist.
