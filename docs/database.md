# Database model

The first migration defines eight models. The second adds sign-in data to accounts, and the third adds tokens for email verification and password resets. The fourth and fifth add the owner, timestamps and history of workspaces, the sixth prepares the management of members, the seventh adds invitations, and the eighth and ninth make their emails recoverable. The tenth adds the foundation of the asset inventory, and the eleventh the external inventory number. Each account has a global ID. Operational records belong to a workspace. A composite foreign key includes the workspace identifier to prevent accidental links across tenants.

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
    Workspace ||--o{ WorkspaceEvent : records
    User ||--o{ WorkspaceEvent : "acted in"
    Workspace ||--o{ WorkspaceInvitation : sends
    User ||--o{ WorkspaceInvitation : invites
    Workspace ||--o{ Asset : owns
    Workspace ||--o| WorkspaceCounter : numbers
    Workspace ||--o{ Location : has
    Workspace ||--o{ Tag : has
    Location |o--o{ Location : contains
    Location |o--o{ Asset : holds
    Asset ||--o{ AssetAddress : "is reached at"
    Asset ||--o{ AssetTag : carries
    Tag ||--o{ AssetTag : marks
    Asset ||--o{ AssetRelationship : "is source or target of"
    User |o--o{ Asset : created
    Workspace ||--o{ Task : tracks
    Membership o|--o{ Asset : manages
    Membership o|--o{ Task : handles
    User |o--o{ Task : completed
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

## Workspaces

- **Owner.** `Membership.role` is the only record of who owns a workspace. The partial unique index `one_workspace_owner` allows one owner at most. Two triggers with the function `require_workspace_owner` need at least one when a transaction ends, so a workspace and its owner must be created in the same transaction, and ownership can move within one. To transfer it, demote the old owner before promoting the new one. The [workspace architecture](workspace-architecture.md#ownership) explains why this also holds for parallel transactions.
- **Do not use the unique key `workspaceId`** that the generated client offers for memberships. It ignores that the index covers owners only. Use `workspaceId_userId`, or `findFirst` with the role.
- **Name.** `workspace_name_valid` requires a trimmed name of 1 to 60 characters. Names are not unique.
- **Deletion.** `deletedAt` marks a deleted workspace. Its rows still exist, so every query outside of `WorkspaceAccessService` that starts from a user must filter it.
- **`WorkspaceEvent`** is the history of a workspace. The trigger `workspace_event_append_only` rejects changes and deletions. `actorId` refers to the account, so events survive the membership, and an account with events cannot be deleted. `workspace_event_metadata_object` requires an object as metadata. Never store secrets, email addresses or names of people there.
- **Viewers receive no work.** The triggers `task_assignee_can_work` and `asset_owner_can_work` reject a viewer as assignee or owner. They lock the membership with `FOR SHARE`, so a role change at the same time cannot slip through. They check new values only: a viewer keeps finished tasks, and a reopened task must lose its assignee. Rows from before the sixth migration are not checked.
- **`Task.completedById`** is the account that finished a task. Unlike the assignee, it stays when the person leaves the workspace. Empty on a finished task means that nobody recorded it. Never fill it from the assignee, who may be somebody else.
- **`WorkspaceInvitation`** offers a role to an address. It stores a digest of the token, and the status follows from `acceptedAt`, `declinedAt`, `revokedAt` and `expiresAt`. At most one of the first three is set (`invitation_one_outcome`). `invitation_never_owner`, `invitation_email_normalized` and `invitation_expires_later` check the rest.
- **One open invitation.** The partial unique index `one_open_invitation` allows one per workspace and address without an outcome. An expired one still counts, because an index cannot depend on the time, so the API replaces it. Do not use the unique key `workspaceId_email` of the generated client, which ignores this condition.
- **`delivery` and `deliveryChangedAt`** show what happened to the latest email and when. `PENDING` promises that it was certainly not sent, because the API sends such emails later. Change them only in `InvitationDeliveryService`, and see [email](email.md#recovery-of-invitations).
- **`invitedById`** refers to the account and not to the membership, so an invitation does not prevent a removal. Deleting rows is allowed here, unlike events. The API does it 30 days after the end of the period.
- Memberships are deleted, not marked. The composite keys of `Task.assigneeId` and `Asset.ownerId` use `RESTRICT`, so all work must be unassigned first. `ON DELETE SET NULL` would also empty `workspaceId`.

The fifth migration does not choose an owner for existing workspaces. It [stops without changes](database-operations.md#existing-workspaces) until each has one.

## Assets

The [asset architecture](assets-architecture.md) shows all columns, indexes and reasons. The API writes assets with their addresses, and nothing writes locations, tags and relationships yet. Rules for everybody who writes them:

- **`Asset.inventoryNumber`** comes only from `reserveInventoryNumbers`, in the transaction that creates the asset. It cannot change, and `WorkspaceCounter` can only grow. A workspace gets its counter with its first asset.
- **`Asset.externalInventoryNumber`** and `externalInventoryKey` are written together, from one result of `checkExternalInventoryNumber`. Both are empty when there is none. The unique index on the key counts archived assets as well.
- **`AssetAddress.kind`** must not get a new value without a new `asset_address_valid`, which would accept every text for it. See [addresses](assets-architecture.md#addresses).
- **`Asset.version`** has to grow by 1 with every `UPDATE`, also with `updateMany`, or `asset_version_counts` refuses it.
- **`AssetAddress.value`** is accepted only in the form that `checkAddress` returns, and `nameKey` of locations and tags has to come from `nameKey`. The database checks that it is lowercase, not that it belongs to the name.
- **Structure.** `location_tree_valid` and `asset_relationship_no_cycle` refuse circles and take an advisory lock for the workspace until the transaction ends. Call `lockWorkspaceStructure` before locking assets when a transaction does both.
- **`AssetRelationship`** of the type `CONNECTED_TO` has the smaller ID as its source. `relationshipEnds` decides that.
- **Do not use the unique keys** `workspaceId_nameKey` of locations and `workspaceId_assetId_value` of addresses, which the generated client offers. They ignore the conditions of `one_root_location_name` and `one_address_without_port`.
- **`archivedAt`** is not a status. Filter it in lists. The database does not prevent changes of archived assets, because the system has to [take them from people who leave](assets-architecture.md#read-only-for-people-not-for-the-system).
- Nothing is deleted with something else. All references use `RESTRICT`, and deleting a workspace leaves its assets as they are.

## Accounts and sessions

These tables have no `workspaceId`, because one account can belong to several workspaces. The [authentication guide](authentication.md) explains how they are used.

- `User.email` is stored trimmed and in lowercase. The CHECK constraint `user_email_normalized` rejects any other form, so the unique index ignores case.
- `PasswordCredential` is optional. Accounts without one cannot sign in with a password.
- `RefreshToken` stores a digest, never the token. `rotatedFromId` is unique, so a token has one successor at most.
- `EmailVerificationToken` and `PasswordResetToken` also store digests only. They are separate tables, so that a token cannot be used for the wrong purpose. `consumedAt` marks a used token and `revokedAt` one that was replaced.
- `User.emailConfirmedAt` is the latest proof of the address. Empty means that only `emailVerifiedAt` is known.
- `User.emailVerifiedAt` is set only by a verification. The third migration does not change existing accounts.
- Deleting an account deletes its credential, sessions and email tokens, and deleting a session deletes its tokens. Memberships still prevent the deletion of an account.

The second migration keeps existing accounts. It normalizes their addresses, leaves their unknown names empty and uses the time of the migration as creation date. It stops without changes when two addresses differ only in case or surrounding spaces.

## Retention

Phase 09.8 kept the behavior of today. Nothing removes operational data automatically, except old [invitations](workspace-architecture.md). The questions have to be answered before the milestones in the [technical debt](technical-debt.md).

| Data                                      | Today                                                                                | To decide                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Activity of workspaces (`WorkspaceEvent`) | Kept forever. The database rejects changes and deletions                             | The period, who may read it, and what happens to references to people who left                                         |
| Deleted workspaces                        | Hidden at once. The Owner can restore them for 30 days, and the rows stay after that | When and how they are deleted permanently, and how that reaches backups                                                |
| Results of checks (`CheckResult`)         | No worker writes them yet                                                            | How long single results are kept, the indexes for reading and deleting them, and whether partitions by time are needed |
| Averages of the monitoring                | Do not exist                                                                         | Which periods are summarized, before single results are deleted, and how long the summaries stay                       |
| History of incidents                      | No incidents exist yet                                                               | Whether it stays as long as the workspace, and how it survives the deletion of the results that caused it              |

**The monitoring needs its answers first.** Its retention, summaries, indexes and partitions belong together, and a later change would have to move many rows.

## Next migrations

Add notification delivery and an append-only incident timeline before shipping the response workflow. Include workspace references in each new operational table. Review the generated SQL for preservation of custom checks and indexes. Prisma tracks neither CHECK constraints nor triggers: `task_incident_reference`, `monitor_settings`, `resolution_evidence`, `user_email_normalized`, `workspace_name_valid`, `workspace_event_metadata_object`, `workspace_requires_owner`, `membership_keeps_owner`, `workspace_event_append_only`, `task_assignee_can_work`, `asset_owner_can_work` and the four rules of `WorkspaceInvitation` exist only in the migration SQL. `npm run db:verify` checks them, as described in [database operations](database-operations.md#integrity-verification).
