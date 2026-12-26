# Nodewatch

Infrastructure monitoring, incident response and team tasks in one workspace.

Nodewatch is designed for IT teams that maintain services and equipment. When a service goes down, the team should see one incident, who owns the response, and what restored service last time. Engineers can also plan maintenance without reporting an outage.

**Status** — Initial database design and executable constraints. The web app, NestJS API and monitoring worker are planned.

## Try the database checks

Use Node.js 22 or 24 and npm. Run from the repository root.

```sh
npm ci
npm test
```

The tests load the initial SQL migration into a disposable PostgreSQL database using PGlite. No local server, credentials or Docker installation is needed. They check workspace references, repeated checks, incident uniqueness and recovery evidence.

To validate the Prisma schema in PowerShell, use a local placeholder URL. Validation does not connect to that database.

```powershell
$env:DATABASE_URL = "postgresql://localhost/nodewatch"
npm run db:validate
```

For an actual deployment, set DATABASE_URL to a dedicated empty PostgreSQL development database and run `npm run db:deploy`. Use migrations to preserve the custom SQL constraints. Never commit credentials.

## Project guide

- [Workspaces and roles](docs/workspaces.md)
- [Architecture and incident flow](docs/architecture.md)
- [Database design](docs/database.md)
- [Prisma schema](packages/db/prisma/schema.prisma)
- [Migration](packages/db/prisma/migrations/0001_initial/migration.sql)

## Roadmap

1. Build a NestJS API for sign-in, workspace creation and membership checks. Test cross-workspace reads and writes.
2. Add the React workspace switcher, equipment registry and Kanban board.
3. Run scheduled HTTP checks against a controlled test service.
4. Automate incident creation, task ownership, notifications and confirmed recovery.
5. Add the live overview and demonstrate an outage with two users.

All product text, code and project documentation use English.
