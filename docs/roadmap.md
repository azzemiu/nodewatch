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

### Phase 08.1 — Authentication, design

- Centered layout for all pages around an account, which replaced a split screen with an illustration
- Sign-in form with validation, errors, loading state and support for password managers
- Preview at `/dev/auth`, only in development

### Phase 08.2 — Authentication, sign-in

- Sign-in page at `/login`, connected to the API, with errors by code and a safe way back to the wanted page
- Temporary page at `/app`, replaced in 09.5.2, with the profile, the email status and signing out
- Guards in the route table, and tests of the real pages with a fake API
- Link to the account on the start page, which sends no request

### Phase 08.3 — Authentication, registration

- Registration page at `/register` with the rules of the API, checked while the user fills in the form
- Result that is the same for new and known addresses and survives a reload
- Links between signing in and registering that keep the wanted page
- "Get started" on the start page, and preview states for registration

### Phase 08.4 — Authentication, email verification

- Page at `/verify-email` for the link in the email, which needs a click and removes the token from the address
- Another verification email on request, after the registration, at `/app` and for links that do not work
- Pause and waiting times that follow the API, and the same answer for all addresses
- Profile that notices a verification in another tab, and preview states

### Phase 08.5 — Authentication, password recovery

- Page at `/forgot-password`, linked from the sign-in page, with the same answer for all addresses
- Page at `/reset-password` for the link in the email, with the password rules of the registration
- Sessions that end in all tabs after the change, while another account stays signed in
- Shared parts for new passwords, requested emails and links, and preview states

### Phase 08.6 — Authentication, integration

- Same waiting time, messages and address check in all forms
- Results that survive a reload, and an empty form when the address is opened again
- Links that work while an answer arrives, also on slow connections
- Success page that never takes the owner of a new password for another account
- Build that works with a strict Content Security Policy
- Tests that wait for what they check, and no longer fail on a busy computer

### Phase 08.7 — Authentication, browser tests

- End-to-end tests in Chromium, Firefox and WebKit with their own database, mail server and API
- Workflow that runs them for pull requests and the main branch
- Sessions that survive reloading a page several times on a slow connection
- Tabs that notice when another tab finds the session ended

### Phase 09.1 — Workspaces, architecture

- Approved [plan](workspace-architecture.md) for workspaces, roles, invitations and their pages

### Phase 09.2 — Workspaces, foundation

- Owner above the three existing roles. The database guarantees exactly one for each workspace
- Timestamps, preparation for recoverable deletion, and an append-only history of each workspace
- Permissions of all roles as the first rules in `packages/domain`
- Access check for all endpoints of a workspace. The API does not start when one has no permission
- Endpoints that create, list and read workspaces

### Phase 09.3 — Workspaces, management

- Member list with search, filter and pages, in which only owners and admins see email addresses
- Role changes, removal and leaving, which unassign work and keep the history of finished tasks
- Ownership transfer and deletion, which need the password and the name of the workspace
- Recovery of deleted workspaces by their owner, for 30 days
- History of all these changes, and a database that refuses work for viewers

### Phase 09.4 — Workspaces, invitations

- Invitations by email that expire, can be sent again, revoked, accepted and declined, and work with or without the link
- Joining only with the invited and verified address, in one transaction, once
- Invitations that end when the inviter loses the permission or the workspace is deleted
- Limits for senders and recipients, and a visible result of the delivery
- Password for restoring a workspace, and transactions that are repeated after a deadlock

### Phase 09.4.1 — Workspaces, audit of the API

- Fresh proof of the address before somebody becomes an admin without the link
- Configurable limit of people, and limits per address that also hold for simultaneous requests and do not reveal other workspaces
- Invitation emails that another process finishes after a crash or an outage, without sending any twice
- Tests of every workspace endpoint for every kind of user, of whole journeys, of a killed API and of an update from before workspaces had owners

### Phase 09.5.1 — Application, design exploration

- Four prototypes of the signed-in application at `/dev/concepts`, only in development and with invented data
- Second version of the fourth prototype with a calmer overview, records with tabs, one stack for each task status and two densities
- Navigation that works with both widths of the sidebar, with browser tests for the prototype
- Approval of the fourth prototype, Watchroom, as the foundation for the application. It is not connected to the API

### Phase 09.5.2 — Application, frame and workspaces

- [Frame](application.md) for signed-in users with a sidebar, a menu on phones and planned pages that say so
- Start page for people without a workspace, creation of workspaces, a list and a switcher
- Overview of a workspace with the role of the user, and the account page at its own address
- Data of accounts and workspaces that stays apart, also with late answers and in several tabs
- Two densities, and a sidebar that remembers its width
- Browser tests with the real API for all of this, in three browsers

### Phase 09.6 — Application, members and invitations

- [Members](members-and-invitations.md) with search, filter, pages and details, and email addresses only for owners and admins
- Changing roles, removing members and leaving a workspace, with the consequences named first
- Inviting, sending again and revoking, with the state of the invitation apart from the state of its email
- Page behind the link of an invitation, for people with and without an account, without the token in the address or in storage
- Received invitations on the start page, the list of workspaces and in the switcher, with a new proof of the address where it is needed
- Journeys with the real API, database and mail server in three browsers

### Phase 09.7 — Application, settings, ownership and recovery

- [Settings of a workspace](settings.md) with its name, a comparison of the roles and a danger zone
- Transfer of the ownership, deletion and recovery, confirmed with the password, and checked instead of repeated when an answer gets lost
- Pages for the account: profile, password, sessions, appearance, received invitations and deleted workspaces
- Explanation of the roles from the shared rules, moved there from the overview
- Journeys with the real API and database in three browsers

### Phase 09.7.1 — Profile and sessions

- Changing the [own name](settings.md#the-account), shown everywhere without reloading, also in other tabs
- [Signing out all other sessions](authentication.md#ending-all-other-sessions) and staying signed in here
- Sessions with the kind of the device, the current one first, and lost answers checked instead of reported
- Forms, dialogs and buttons that fit with a text size of 200 %

### Phase 09.8 — Audit

- Review and measurements of the whole system, with the open points in the [technical debt](technical-debt.md)
- Pages, including the start page, that fit with a text size of 200 % on the smallest phones
- API that does not start without an explicit environment
- Layers of the web application enforced by ESLint
- Framework in a file of its own, which browsers keep after a release
- Workflows with actions that run on a supported version of Node.js
- Further journeys through several parts, with the real API

### Phase 10.1 — Assets, architecture

- [Architecture](assets-architecture.md) of the inventory, with measurements, and approved decisions

### Phase 10.2 — Assets, database, rules and contracts

- Tables for assets with addresses, locations, tags, relationships and inventory numbers, with rules that the database enforces, also between parallel changes
- 25 types with the fields that belong to them, and a way to change these fields later
- Permission `assets:view-details`, and contracts that keep technical details apart from what Viewers see
- An event for each asset that loses its responsible person
- No endpoints and no pages

### Phase 10.2.1 — Assets, finalization of the foundation

- Optional [external inventory number](assets-architecture.md#external-inventory-numbers) of the organization, unique in the workspace without regard to case
- Confirmed rules for Viewers, also for sorting and for other features that name an asset
- Measurements of creating at the same time, and a review of what older general kinds lose
- No endpoints and no pages

### Phase 10.3 — Assets, core API

- [Endpoints](backend.md#assets) to create, find, change, archive and restore assets, and to read their history
- Viewers receive no technical details, neither directly nor through search, filters, order or history
- A repeated creation returns the existing asset, and a change of an old version is refused
- Measurements over HTTP with up to 10,000 assets

### Phase 10.3.1 — Assets, audit of the core API

- Review of permissions, visibility, simultaneous changes and validation, with [corrections](assets-architecture.md#implementation) of three defects
- [What the pages need to know](assets-architecture.md#what-the-api-means-for-pages) about the API, and the exact behavior of [rate limits](authentication.md#rate-limits)

## Planned

1. **Web application.** Add the dashboard, equipment registry and Kanban board. The [design references](design-references.md) describe the approved direction. The equipment registry is Phase 10. Its [next steps](assets-architecture.md#implementation) are the design (10.4), locations, tags and groups (10.5), the pages (10.6), relationships and changing several assets (10.7), and an audit (10.8). The design and the pages follow the [requirements from the audit of the API](assets-architecture.md#what-the-api-means-for-pages). Changes of several assets begin with two decisions: when permissions are checked again (TD-30) and what the rate limit counts (TD-31). An import (TD-31) and a second API process (TD-13) also need a new look at the rate limits. All are in the [technical debt](technical-debt.md).
2. **Monitoring worker.** Run scheduled HTTP checks against a controlled test service. The [retention](database.md#retention) of results and the restrictions of destinations (TD-05) come first.
3. **Incident response.** Automate incident creation, task ownership, notifications and confirmed recovery. The notifications include messages about a removal from a workspace, a transfer and a deletion, which were deferred in 09.4.
4. **Live overview.** Add WebSocket updates and demonstrate an outage with two users.

## Improvements of the application

These were agreed in the review of 09.5.2, or found in 09.7. None of them exists yet.

- **Command palette and quick actions**, when there are enough pages and actions to find
- **Full overview of monitoring** at `/w/:workspaceId`, with measured data only
- **Changing the email address of an account**, a second factor, deleting an account, and more messages about security, which need [new endpoints](settings.md#missing-in-the-api)
- **Creating further workspaces in a dialog.** The page stays for the first one and for direct links
- **Navigation on phones**, for example a bar with tabs when several pages exist

## Later, when justified

- **Python agents** report host metrics after HTTP monitoring works end to end.
- **Redis** is added only after measuring a workload that needs a cache.
- **RabbitMQ** is added when separate consumers or delivery guarantees justify a broker. PostgreSQL claims scheduled runs until then.
- **AI services** can be evaluated once real incident records exist.
