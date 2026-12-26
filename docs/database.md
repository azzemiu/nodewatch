# Database model

The first migration defines eight models. The second adds sign-in data to accounts, and the third adds tokens for email verification and password resets. Each account has a global ID. Operational records belong to a workspace. A composite foreign key includes the workspace identifier to prevent accidental links across tenants.

```mermaid
erDiagram
    User ||--o| PasswordCredential : "signs in with"
    User ||--o{ Session : opens
    Session ||--o{ RefreshToken : uses
    RefreshToken |o--o| RefreshToken : replaces
    User ||--o{ EmailVerificationToken : "verifies with"
    User ||--o{ PasswordResetToken : "recovers with"
    User ||--o{ Membership : joins
    Workspace ||--o{ Membership : includes
    Workspace ||--o{ Asset : owns
    Workspace ||--o{ Task : tracks
    Membership o|--o{ Asset : manages
    Membership o|--o{ Task : handles
    Asset ||--o| Monitor : has
    Monitor ||--o{ CheckResult : records
    Monitor ||--o{ Incident : triggers
    Asset o|--o{ Task : concerns
    Incident o|--o{ Task : coordinates
```

## Data integrity

- A monitor uses the same workspace and asset key as the target. In the MVP only services can be configured for HTTP checks. The application must enforce this asset type rule.
- A scheduled time identifies one check slot per monitor. The result may include an HTTP status or a transport error.
- The SQL migration adds partial unique indexes for a single unresolved incident per monitor and at most one primary task per incident. An application transaction must create both records together. The Prisma schema declares the same indexes, so Prisma does not treat them as drift. The generated client then offers `workspaceId_assetId` on incidents and `workspaceId_incidentId` on tasks as unique keys, although several resolved incidents or follow-up tasks can share them. Do not use these keys in `findUnique`, `update`, `delete` or `upsert`. Use `findFirst` with an explicit `state` or `kind` filter.
- A planned task may exist without an asset. A primary or follow-up task requires a matching incident and asset in the same workspace. The board groups tasks by state.
- The primary task holds the response owner. A null assignee means Unassigned. Workspace membership alone does not prove write access. The API must verify role and scope on each access.
- Resolution requires acknowledgement, recovery and resolution timestamps plus a nonblank outcome. Verifying consecutive successful checks and updating the primary task are responsibilities of the domain service.

## Accounts and sessions

These tables have no `workspaceId`, because one account can belong to several workspaces. The [authentication guide](authentication.md) explains how they are used.

- `User.email` is stored trimmed and in lowercase. The CHECK constraint `user_email_normalized` rejects any other form, so the unique index ignores case.
- `PasswordCredential` is optional. Accounts without one cannot sign in with a password.
- `RefreshToken` stores a digest, never the token. `rotatedFromId` is unique, so a token has one successor at most.
- `EmailVerificationToken` and `PasswordResetToken` also store digests only. They are separate tables, so that a token cannot be used for the wrong purpose. `consumedAt` marks a used token and `revokedAt` one that was replaced.
- `User.emailVerifiedAt` is set only by a verification. The third migration does not change existing accounts.
- Deleting an account deletes its credential, sessions and email tokens, and deleting a session deletes its tokens. Memberships still prevent the deletion of an account.

The second migration keeps existing accounts. It normalizes their addresses, leaves their unknown names empty and uses the time of the migration as creation date. It stops without changes when two addresses differ only in case or surrounding spaces.

## Next migrations

Add invitations, notification delivery and an append-only incident timeline before shipping the response workflow. Include workspace references in each new operational table. Review the generated SQL for preservation of custom checks and indexes. Prisma does not track CHECK constraints: `task_incident_reference`, `monitor_settings`, `resolution_evidence` and `user_email_normalized` exist only in the migration SQL. `npm run db:verify` checks them, as described in [database operations](database-operations.md#integrity-verification).
