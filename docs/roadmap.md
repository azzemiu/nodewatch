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

### Phase 03 — Backend foundation

- NestJS application with validated configuration, versioned routes and graceful shutdown
- Prisma Client with a managed connection pool, provided by the database package
- Consistent error responses, request IDs and structured logs
- Liveness and readiness endpoints, and OpenAPI documentation

### Phase 04.1 — Authentication

- Registration and sign-in with Argon2id password hashes
- Short-lived access tokens and rotating refresh tokens with reuse detection
- Session list, sign-out from one device or all devices, and automatic cleanup
- Protected endpoints by default, CSRF protection and rate limits

### Phase 04.2 — Email verification and password management

- Email delivery over SMTP with HTML and plain-text templates, and Mailpit for development
- Address verification with single-use links, and a guard for endpoints that need a verified address
- Password recovery and password changes that end all sessions
- Responses that do not reveal which addresses have an account

### Phase 05.1 — Frontend foundation

- React application with routing, error pages, validated configuration and an API client
- Light, dark and system themes without a flash on load
- System status page that checks the API and PostgreSQL
- Shared contracts for health checks and errors

### Phase 05.2 — Frontend sessions

- Session management with access tokens in memory, coordinated between tabs
- Protected requests that renew an expired token once
- Hooks for all account actions, and route guards for future pages
- Shared contracts for authentication

### Phase 06.1 — Design system

- Design tokens for both themes, with tested contrast, and the Geist fonts
- Accessible basic components, adapted from shadcn/ui
- Shared components for statuses, page headers, and loading, empty and error states
- Showcase of all components, available in development only

### Phase 06.2 — Branding

- Approved Signal logo as one component, in headers and on error pages
- Browser icons
- Logo in all emails, attached to the message
- Guides for the brand and for the design of future pages

### Phase 07.2 — Landing page, first part

- Start page with its own header, a hero and a preview of the planned dashboard
- Short demonstration of an outage with sample data, without requests
- Check strip as a shared component

### Phase 07.3 — Landing page, interactive sections

- Four selectable demonstrations of monitoring, incidents, tasks and teamwork
- Simulation of an incident, in which the visitor acknowledges and resolves it
- Links to both sections in the header

### Phase 07.3.2 — Landing page, motion

- Demonstrations that change without empty moments and can be interrupted
- Incident workflow in which each reaction follows its cause
- Shared curves, a duration for demonstrations, and reactions of buttons and the theme switch

### Phase 07.3.3 — Landing page, redesign

- New page with its own direction, which replaces the one from the phases 07.2 to 07.3.2 and completes the sections planned for later
- Outage as an interactive drawing in the hero, and working demonstrations of detection, inventory, team board and dashboard
- Questions, closing section and footer

### Phase 07.6 — Landing page, polish

- Outage in which every decision appears only after its reason is visible
- Interruptible routes, checks and cards, and a slider with buttons for the four moments
- Link to the overview, marking of the current section, and controls of 44 px on touch screens
- Start page that loads together with the application

## Planned

1. **Access control.** Add workspace creation, invitations and membership checks to the API. Test cross-workspace reads and writes.
2. **Web application.** Add pages for sign-in and accounts, the workspace switcher, dashboard, equipment registry and Kanban board. The [design references](design-references.md) describe the approved direction.
3. **Monitoring worker.** Run scheduled HTTP checks against a controlled test service.
4. **Incident response.** Automate incident creation, task ownership, notifications and confirmed recovery.
5. **Live overview.** Add WebSocket updates and demonstrate an outage with two users.

## Later, when justified

- **Python agents** report host metrics after HTTP monitoring works end to end.
- **Redis** is added only after measuring a workload that needs a cache.
- **RabbitMQ** is added when separate consumers or delivery guarantees justify a broker. PostgreSQL claims scheduled runs until then.
- **AI services** can be evaluated once real incident records exist.
