# Workspace architecture

**Status: approved plan. Phases 09.2 to 09.6 are implemented, all later phases are not.** This document explains the design of workspaces, membership, invitations and access control. [Workspaces and permissions](workspaces.md) describes the rules and what the API offers today, and the [roadmap](roadmap.md) shows what exists.

Sections are marked **Implemented** or **Planned** where both occur. The [decisions](#decisions-of-the-review) of the review replaced some parts of the first proposal, most of all with a dedicated owner.

## Starting point

### What exists

| Area           | State                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database       | `Workspace` and `Membership` with timestamps, soft deletion, exactly one owner, `WorkspaceEvent`, and operational tables with composite keys                                                           |
| Domain package | The permissions of all four roles, who may manage whom, and the period of recovery, with tests                                                                                                         |
| API            | Global `WorkspaceAccessGuard`, `@RequirePermission()`, a check of all routes at the start, and endpoints for workspaces, members, transfer, deletion and recovery                                      |
| Access tokens  | Contain the user and the session, no roles and no workspaces. The session is checked in the database on every request                                                                                  |
| Email          | Templates, SMTP delivery after the response, Mailpit, and single-use tokens stored as digests                                                                                                          |
| Web sessions   | One session for all tabs. All private queries are removed when the user signs out or changes                                                                                                           |
| Web parts      | Frame, start page, creation, list and switcher, see the [application guide](application.md). Link tokens that leave the address, all needed basic components, and states for loading, empty and errors |
| Tests          | Disposable databases, an SMTP server for tests, and browser tests with several people                                                                                                                  |

### What is missing

- Pages for members, invitations and settings.

### Conflicts and risks

These were found before the implementation. Phase 09.2 resolved 4, 6 and 7, phase 09.3 resolved 1 and 3, and phase 09.4 resolved 10 for invitations.

1. **Members with any work cannot be removed.** `Task.assigneeId` and `Asset.ownerId` refer to the membership with `RESTRICT`. One finished task is enough to block the removal. "Unassign their open work" in the requirements is therefore not sufficient.
2. **The obvious fix fails.** `ON DELETE SET NULL` on a composite key also empties `workspaceId`, which is not allowed. PostgreSQL can limit it to one column, but Prisma cannot describe that.
3. **The database accepts viewers as assignees.** The foreign key proves membership, not the role. A demotion can leave work with somebody who may not do it.
4. **Nothing guaranteed that somebody is responsible.** Counting admins and then changing a row is not safe when two requests do it at once. Resolved by the [owner](#ownership).
5. **"Notify the remaining admins" cannot be built yet.** There are no notifications.
6. **"Keep a history of prior actions" had no place.** Deleting a membership destroys the only trace of it. Resolved by [events](#activity-history).
7. **Constraint tests insert rows by position**, such as `INSERT INTO "Workspace" VALUES (id, name)`. New columns need defaults, or these tests break. Resolved.
8. **Foreign key errors become a 500.** The API recognizes only unique violations.
9. **Rate limits live in the memory of one process.** This is a known limit, which also applies to invitations.
10. **An email can be lost** when the process stops. Invitations are therefore stored, and another process [finishes](email.md#recovery-of-invitations) what was left behind.

## Workspaces

### Rules

| Rule                                                                                   | State       |
| -------------------------------------------------------------------------------------- | ----------- |
| One account can belong to several workspaces, with its own role in each                | Implemented |
| Creating a workspace also creates the owner and the first event, or nothing            | Implemented |
| Creating a workspace needs a verified address                                          | Implemented |
| Every workspace has exactly one owner, also with parallel requests                     | Implemented |
| Membership and role are read from the database on every request                        | Implemented |
| Removal ends access with the next request                                              | Implemented |
| A deleted workspace is invisible to everyone at once, except to its owner for recovery | Implemented |
| The owner cannot leave without transferring the workspace first                        | Implemented |
| Only the owner deletes a workspace, and can recover it for 30 days                     | Implemented |
| A workspace has at most 200 people, including pending invitations. Configurable        | Implemented |

### Decisions

- **Name.** 1 to 60 characters, trimmed, in Unicode normalization form C, without control characters or marks that change the direction of text. It does not have to be unique, because telling somebody that a name is taken would reveal other customers.
- **Identifier.** The existing UUID, also in addresses. Readable names in addresses need uniqueness, reserved words, redirects after renaming, and an answer to who may own a name. They can be added later without changing anything here.
- **Settings.** A name is a column. A settings table or a JSON column without a second setting would be speculation.

### Ownership

**Implemented.**

`Membership.role = 'OWNER'` is the only record of the owner. A column such as `Workspace.ownerId` was rejected: it would be a second source that can contradict the role, and it would need a reference in a circle. The database guarantees both halves of "exactly one":

| Half         | Guarantee                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| At most one  | The partial unique index `one_workspace_owner` on `workspaceId` for rows with the role `OWNER`                                                                                 |
| At least one | The triggers `workspace_requires_owner` (new workspace) and `membership_keeps_owner` (owner changed or removed). They run at the end of the transaction, so ownership can move |

**Why this holds for parallel transactions.** Assume that a workspace has the owner A. Every change that takes the role from A has to lock the row of A, so there is one such transaction at a time. A second one waits, and then finds that its row has changed. Whoever becomes the owner meanwhile inserts a value into the unique index, and a second value waits for the first transaction and fails if it is committed. The trigger of the transaction that removed A therefore sees either its own new owner, or none and fails. Tests on a real server run these races without any lock of the application, 25 times each.

**What the application adds.** `WorkspaceAccessService.withLock` puts such changes in one line and checks the role again, so that the second of two transfers gets `PERMISSION_DENIED` and not a database error. In a transfer, the old owner is demoted to Admin first and the new one promoted second, because the unique index is checked at once.

The rule also applies to deleted workspaces, because only the owner may recover them.

**Transfer.** Only the owner can start it, with the name of the workspace and the password. The new owner must be a member with a verified address, in any role. The previous owner becomes an Admin and keeps assigned work. The transaction locks the account of the owner, then the workspace, then the new owner, and checks the password, the role and the membership again.

### Deletion and recovery

**Implemented.**

- Deletion sets `deletedAt`, revokes the open invitations and adds events. Memberships, roles and work do not change, so they are valid again after a recovery. Rows stay, because all foreign keys use `RESTRICT` and a mistake must be reversible.
- It needs the owner, the name of the workspace and the password. It is a `POST` and not a `DELETE`, because many clients and proxies drop the body of a `DELETE`.
- `WorkspaceAccessService` finds active workspaces only, so all endpoints below a workspace answer 404 at once, also for the owner.
- **Recovery has a path of its own:** `/deleted-workspaces` and `WorkspaceRecoveryService`. The guard needs no exception for it, and no other code can find a deleted workspace by accident. Each query requires the role `OWNER`. Everybody else gets the 404 of an unknown workspace.
- The owner cannot change while a workspace is deleted, because each transfer needs an active one. After a transfer, only the new owner can delete and recover.
- The 30 days end exactly 30 times 24 hours after `deletedAt`, in UTC. The rule is in `packages/domain`. After that, the workspace is no longer listed and a recovery answers `RECOVERY_PERIOD_OVER`.
- Recovery needs the password, but not the name. It gives all former members access again, so an unattended browser must not be enough.
- Nobody is notified about a removal, a transfer or a deletion. **These messages are deferred to the phase that adds notifications**, so that people can choose how they receive them.
- **Nothing is deleted permanently yet.** A later phase has to plan it, including the history and backups. Until then, the interface must not promise a permanent deletion.

What later phases must do:

| Part                    | While the workspace is deleted                                                                               | After a recovery                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Monitors and the worker | Claim no checks. Read `deletedAt` again when a result is saved, and discard late results                     | Show **Unknown** until the first new result. Do not catch up on missed checks |
| Incidents               | Stay as they are, without reminders or notifications                                                         | Continue. The gap must not count as an outage or as uptime                    |
| Invitations             | Revoked by the deletion. They cannot be accepted, sent or previewed, with the same answer as an invalid link | Stay revoked. The address can be invited again                                |
| WebSocket subscriptions | End at once                                                                                                  | Clients subscribe again                                                       |

| MVP                                           | Later, when needed                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| Create, rename, delete, recover, list, switch | Final cleanup of deleted workspaces. Needed before real customers use this |
| Members, roles, transfer, leaving, removing   | Archiving                                                                  |
| Invitations by email                          | Invitation links for everybody, bulk invitations, domains, SSO and SCIM    |
| Events in the database                        | A page that shows them                                                     |
| Four fixed roles                              | Custom roles, groups, an organization above workspaces                     |

## Access control

### Where each responsibility belongs

| Part                                   | Responsibility                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `packages/shared`                      | Names of roles and permissions, and the contracts                                                       |
| `packages/domain`                      | Which role has which permission. Plain functions without a database                                     |
| `AccessTokenGuard`                     | Who is asking                                                                                           |
| `WorkspaceAccessGuard`                 | Is this person a member, and does the role have the permission of this endpoint                         |
| `@RequirePermission('members:manage')` | States the permission next to the endpoint                                                              |
| `WorkspaceRoutesCheck`                 | Stops the start of the API when an endpoint of a workspace has no permission                            |
| `@CurrentWorkspace()`                  | Gives the checked workspace, user and role to the controller                                            |
| `WorkspaceAccessService`               | The check itself. Entry points other than HTTP call it directly. `withLock` repeats it in a transaction |
| Services                               | Rules that depend on a record or on other rows, inside the transaction, always with `workspaceId`       |
| Database                               | No reference across workspaces, unique rows, exactly one owner                                          |
| Web application                        | Hides what the user cannot do. This is a convenience, never protection                                  |

Three alternatives were rejected. Roles in access tokens stay valid after a removal. Checks only in services are easy to forget. Row-level security in PostgreSQL would be a good second barrier, but every query would need a transaction that sets the workspace. It can be reconsidered before large customers arrive.

### Path of a request

```mermaid
flowchart TD
    A[Request with workspace ID in the path] --> B{Valid token and session?}
    B -- no --> B1[401 UNAUTHORIZED]
    B -- yes --> C{Endpoint states a permission?}
    C -- no --> C1[The API does not start]
    C -- yes --> D{Active workspace and membership?}
    D -- no --> D1[404 WORKSPACE_NOT_FOUND]
    D -- yes --> E{Role has the permission?}
    E -- no --> E1[403 PERMISSION_DENIED]
    E -- yes --> F[Service, scoped by workspace ID]
```

- **The guard is global** and acts on every route with `:workspaceId`. At the start, the API goes through all registered routes. It stops if an endpoint below a workspace has no permission, is public, or names its parameter differently, so a forgotten decorator cannot open an endpoint.
- **404 for strangers.** An unknown, deleted, malformed or foreign workspace gets the same answer. Members without the permission get 403, because they already know that the workspace exists.
- **The workspace is always in the path**, never in a header, a body or a "current workspace" on the server. Two tabs can therefore show two workspaces.
- **Records of other workspaces do not exist.** Queries use the pair of workspace and ID, so an ID from elsewhere gives 404.

### Permission matrix

The matrix is approved and implemented in `packages/domain`. The permissions for assets, monitors, incidents, tasks and comments have no endpoints yet.

| Action                                            | Permission            | Owner | Admin | Member | Viewer |
| ------------------------------------------------- | --------------------- | ----- | ----- | ------ | ------ |
| See assets, checks, incidents, tasks and comments | `workspace:view`      | Yes   | Yes   | Yes    | Yes    |
| See names and roles of members                    | `workspace:view`      | Yes   | Yes   | Yes    | Yes    |
| Create, edit, move and assign tasks               | `tasks:write`         | Yes   | Yes   | Yes    | No     |
| Acknowledge and resolve incidents                 | `incidents:respond`   | Yes   | Yes   | Yes    | No     |
| Write comments, edit and delete own ones          | `comments:write`      | Yes   | Yes   | Yes    | No     |
| Be assigned a task or own an asset                | `work:receive`        | Yes   | Yes   | Yes    | No     |
| Delete comments of others                         | `comments:moderate`   | Yes   | Yes   | No     | No     |
| Create, edit and remove assets, choose owners     | `assets:manage`       | Yes   | Yes   | No     | No     |
| Configure monitors                                | `monitors:manage`     | Yes   | Yes   | No     | No     |
| Rename the workspace                              | `workspace:manage`    | Yes   | Yes   | No     | No     |
| See email addresses of other members              | `members:view-emails` | Yes   | Yes   | No     | No     |
| Invite, change and remove Members and Viewers     | `members:manage`      | Yes   | Yes   | No     | No     |
| Appoint, demote and remove Admins                 | `admins:manage`       | Yes   | No    | No     | No     |
| Transfer the ownership                            | `ownership:transfer`  | Yes   | No    | No     | No     |
| Delete and recover the workspace                  | `workspace:delete`    | Yes   | No    | No     | No     |
| Own notifications and their preferences           | Membership only       | Yes   | Yes   | Yes    | Yes    |
| Leave the workspace                               | Membership only       | No    | Yes   | Yes    | Yes    |

`members:manage` alone is not enough for a change of a member. `canManageRole` in `packages/domain` must allow both the current **and** the new role: Members and Viewers for `members:manage`, Admins for `admins:manage`, and an Owner for nobody. The role `OWNER` changes only through a transfer. The same applies to the role of an invitation.

The map is a constant in code. There is no permission table.

## Database

### Assessment

The design is sound. The composite keys do what they promise, the primary keys of `Membership` and `Workspace` serve the access check with one index lookup each (checked with 20,000 workspaces), and `Membership_userId_idx` serves the list of workspaces. `Asset`, `Monitor`, `Incident`, `CheckResult` and `Task` need no change now.

### Changes

**Implemented.** The [database guide](database.md#workspaces) describes the tables.

```mermaid
erDiagram
    User ||--o{ Membership : has
    Workspace ||--o{ Membership : includes
    Workspace ||--o{ WorkspaceInvitation : sends
    Workspace ||--o{ WorkspaceEvent : records
    User |o--o{ WorkspaceInvitation : "invited by"
    User ||--o{ WorkspaceEvent : "acted in"
```

`WorkspaceInvitation` contains `workspaceId`, `id`, `email`, `role`, `tokenDigest` (unique), `invitedById`, `createdAt`, `lastSentAt`, `expiresAt`, `delivery`, `deliveryChangedAt`, `acceptedAt`, `declinedAt` and `revokedAt`. The history says who accepted, so the plan's `acceptedById` was left out.

- **Partial unique index `one_open_invitation`** on `("workspaceId", "email")` where the three times of an outcome are empty. An expired invitation still counts as open, because an index cannot depend on the time. Inviting again replaces it in the same transaction.
- **CHECK rules** `invitation_email_normalized`, `invitation_one_outcome`, `invitation_expires_later` and `invitation_never_owner`.
- **Indexes** `WorkspaceInvitation (email)` for the invitations of a person, and `(delivery, deliveryChangedAt)` for emails that were left behind.
- **`invitedById` refers to `User`, not to `Membership`.** Otherwise an open invitation would block the removal of the person who sent it, which is conflict 1 again.
- **The status of an invitation is derived** from its timestamps, so it cannot contradict them.

### Activity history

**Implemented for workspaces, members and invitations.** Each change adds one `WorkspaceEvent` in its own transaction, so neither exists without the other.

- **Fields:** workspace, actor, type, target (kind and ID), time and metadata.
- **The actor refers to `User`**, so the event survives the membership. The target has no foreign key, so the event survives the target.
- **Append-only.** The trigger `workspace_event_append_only` rejects every change, deletion and truncation. It protects against mistakes in the application, not against a database administrator, who can disable it.
- **Safe metadata.** `WorkspaceEventsService` accepts only the listed events, each with its own fields. Secrets, email addresses, names of people and request bodies do not belong there.
- Technical logs are separate. They contain IDs for finding errors, and may be deleted at any time.
- There is no endpoint and no page for the history. The final cleanup has to decide how long events are kept.

| Type                                                                                    | Target     | Metadata                                                                         |
| --------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------- |
| `WORKSPACE_CREATED`                                                                     | Workspace  | Name                                                                             |
| `WORKSPACE_UPDATED`                                                                     | Workspace  | Previous and new name                                                            |
| `WORKSPACE_DELETED`                                                                     | Workspace  | None                                                                             |
| `WORKSPACE_RESTORED`                                                                    | Workspace  | Time of the deletion                                                             |
| `MEMBER_ROLE_CHANGED`                                                                   | Member     | Previous and new role, number of unassigned tasks and assets                     |
| `MEMBER_REMOVED`, `MEMBER_LEFT`                                                         | Member     | Previous role, number of unassigned tasks and assets                             |
| `MEMBER_JOINED`                                                                         | Member     | Role and ID of the invitation                                                    |
| `INVITATION_CREATED`, `INVITATION_RESENT`, `INVITATION_ACCEPTED`, `INVITATION_DECLINED` | Invitation | Role                                                                             |
| `INVITATION_REVOKED`                                                                    | Invitation | Role, and whether somebody requested it or the inviter lost the permission       |
| `OWNERSHIP_TRANSFERRED`                                                                 | New owner  | Previous role of the new owner, new role of the previous owner, who is the actor |

A request that changes nothing, such as the same name again, adds no event. Neither do repeated requests and those that fail. Events never contain the invited address.

### Removing and demoting

**Implemented.** The work is unassigned first, then the membership is changed or deleted, in one transaction. `workspaceId` is never emptied.

Memberships are deleted, not marked. A mark would have to be checked in every query and foreign key, and forgetting it once would give access.

| Change                    | Tasks                                                | Assets         | Open invitations by this person |
| ------------------------- | ---------------------------------------------------- | -------------- | ------------------------------- |
| Remove or leave           | All lose their assignee, also finished ones          | Lose the owner | Cancelled                       |
| Demote to Viewer          | Open ones lose their assignee. Finished ones keep it | Lose the owner | Cancelled                       |
| Admin to Member           | Unchanged                                            | Unchanged      | Cancelled                       |
| Owner to Admin (transfer) | Unchanged                                            | Unchanged      | Those for Admins are cancelled  |

- `RESTRICT` stays. If the code forgets a table, the removal fails instead of losing data silently.
- `completedById` says who finished a task and survives the membership. **Empty on a finished task means unknown.** A removal does not fill it from the assignee, because that person may not have done the work. The phase that adds tasks must set it when a task is finished, and clear it when one is reopened.
- Cancelling invitations closes a back door: a removed Admin could otherwise return with a second account.
- **A Viewer cannot receive work.** The triggers `task_assignee_can_work` and `asset_owner_can_work` enforce it, because the API and the worker will both assign work. A reopened task of a Viewer must lose its assignee, which the trigger does not notice.
- The account and its sessions stay, and so does the access to other workspaces.
- The answer contains the number of changed tasks and assets, so that the page can report them. Notifying admins waits until notifications exist.

### Concurrency

**Implemented.**

All changes of members, roles, ownership and invitations, renaming and deletion use `WorkspaceAccessService.withLock`:

1. Lock the workspace row with `FOR NO KEY UPDATE`. This puts these rare changes in one line and does not block work on tasks or assets.
2. Check the membership, the workspace and the permission again, in a statement of its own. The guard ran before the lock, and a statement that waited for a lock would still see the old role.
3. For a removal or demotion, lock the membership with `FOR UPDATE`, so that nobody can assign work to it meanwhile. Then unassign and change it.
4. Write the event in the same transaction, and send emails after it.

- **Order of locks:** account, workspace, membership, then other rows. Always the same, to avoid deadlocks.
- **An invited person** is not a member yet, so `withLock` does not fit. `ReceivedInvitationsService` uses `WorkspaceAccessService.lockForInvited`, which takes the same lock, and then reads the invitation again.
- **Conflicts.** `DatabaseService.transaction` runs a transaction again when PostgreSQL ended it because of a deadlock or a serialization failure, at most three times. That is safe, because nothing of it was saved, and emails are sent after it. Other errors and lost connections are never repeated, because their outcome can be unknown. When all attempts fail, the client gets 503 `DATABASE_CONFLICT`.
- **Invitations to one address** take an advisory lock on the address after the workspace, so that several workspaces cannot exceed the common limit together. Each transaction takes only one, so nobody waits in a circle.
- **Deleting a workspace** revokes its invitations within the same lock. An acceptance at the same time either comes first and stays, or finds the workspace deleted.
- **Changes with a password** use `ReauthenticationService.withPassword`, which locks the account, and then `WorkspaceAccessService.lock` in the same transaction.
- **For the phase that adds tasks:** the triggers lock the new assignee with `FOR SHARE`. Assign work before changing other rows of tasks in a transaction, or lock the membership first. Otherwise a removal at the same time can cause a deadlock, which PostgreSQL ends with an error.
- **Tested on PostgreSQL 17 with separate connections:** transfers against transfers, removals and role changes, an Admin who is demoted or removed while their own changes wait, assignments before and after a removal or demotion, and deletions against recoveries and changes. After each, the tests replay the history and compare it with the memberships.
- Ordinary requests that have passed the guard may finish while a removal happens. Every later request is refused.

### Migration

| Migration                      | Phase  | Content                                                                                                |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------ |
| `workspace_owner_role`         | 09.2   | Adds `OWNER` to the roles. PostgreSQL cannot use a new value in the same transaction                   |
| `workspace_foundation`         | 09.2   | Timestamps, `deletedAt`, the owner rule and the history                                                |
| `workspace_management`         | 09.3   | New types of events, `Task.completedById`, and the triggers against work of Viewers                    |
| `workspace_invitations`        | 09.4   | Invitations, their events, and `User.emailConfirmedAt`                                                 |
| `invitation_delivery`          | 09.4.1 | Adds `SENDING` and `UNKNOWN` to the states of an email                                                 |
| `invitation_delivery_recovery` | 09.4.1 | `deliveryChangedAt` and its index. Older `PENDING` emails become `UNKNOWN`, so that none is sent twice |

- The second migration **stops without changes** when an existing workspace does not have exactly one owner, or when a name breaks the rules. Nobody becomes an owner and nothing is renamed silently. [Database operations](database-operations.md#existing-workspaces) describes how to choose the owners.
- Existing workspaces and memberships get the time of the migration as their creation date. No events are invented for them.
- Applied migrations stay unchanged.

## Invitations

**The API and the emails are implemented, the pages are not.** The [backend guide](backend.md#invitations) describes the endpoints.

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending: Owner or Admin invites
    Pending --> Pending: Resend, new token and new period
    Pending --> Accepted: Person with this verified address
    Pending --> Declined: Person with this verified address
    Pending --> Revoked: Owner or Admin, sender loses that role, or workspace deleted
    Pending --> Expired: After 7 days
    Expired --> Pending: Resend
    Accepted --> [*]
    Declined --> [*]
    Revoked --> [*]
```

### What the link proves

An invitation belongs to an address. **Only a signed-in account with exactly this verified address can accept it.** The token in the email is not enough, so a forwarded message gives nobody access.

It follows that the token cannot be the only way in either. Somebody new opens the invitation, registers, and then verifies the address with a second email, often in another tab. The token of the first link is gone by then, because the application never stores such tokens. Therefore:

- **With the link:** the token shows the invitation before signing in: workspace, role, sender and address.
- **Without the link:** a signed-in person with a verified address sees all open invitations for it and can accept them there.

Both ways end in the same operation with the same checks. An invitation works once, however it is accepted.

One case remains: an address that now belongs to somebody else, whose old account still exists. `emailVerifiedAt` only proves that the person had the mailbox at that time. Accepting without the link is approved with these safeguards:

- **Fresh proof.** Listing, accepting and declining without the link need a confirmation of the address that is less than 90 days old. `User.emailConfirmedAt` stores the latest one, because `emailVerifiedAt` is set only once. A new person always meets this. Otherwise the API answers `EMAIL_CONFIRMATION_REQUIRED`, and `POST /auth/confirm-email` sends a new link. The link of the invitation proves the same.
- **More for Admins.** Accepting this role without the link also needs a confirmation after the latest email was requested. A resend asks for it again. `GET /invitations` reports it as `confirmationRequired`. The 90 days stay for Members and Viewers.
- **Expiry.** An invitation ends after 7 days, and sending it again starts a new period with a new token.
- **Still wanted.** Accepting checks within the workspace lock that the workspace is active, the invitation is open, and the sender may still give this role.
- **Visible.** The event names the account that joined, and the Owner and Admins see it among the members.

**The 90 days are a compromise.** The API cannot notice when a mailbox gets a new owner. Within the period, the former owner of an address could still accept an invitation as Member or Viewer that was meant for the new one. A shorter period makes this less likely and asks regular users more often. `INVITATION_CONFIRMATION_MAX_AGE_DAYS` changes it. The sender sees the name of the person who joined.

```mermaid
sequenceDiagram
    actor Admin
    actor Person
    participant Web
    participant API
    Admin->>API: Invite address and role
    API->>API: Lock workspace, check, store digest
    API-->>Admin: Pending invitation
    API-)Person: Email with link, after the response
    Person->>Web: Opens the link
    Web->>API: Preview with token
    API-->>Web: Workspace, role, sender, address
    alt New person
        Person->>API: Register, verify address, sign in
    else Existing account
        Person->>API: Sign in
    end
    Person->>API: Accept
    API->>API: Lock workspace, check address, use once, add membership
    API-->>Person: Workspace
```

### Rules

| Case                                                                                | Behavior                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing or new account                                                             | Same answer and same email. The Admin does not learn whether an account exists                                                                              |
| Address of a member                                                                 | 409 `ALREADY_MEMBER`. Admins can see members anyway                                                                                                         |
| Second invitation while one is pending                                              | 409 `INVITATION_PENDING`. Resend or cancel it instead                                                                                                       |
| Resend                                                                              | New token and new period, also for an expired invitation. The older link stops working. At most once per minute. The person who resends becomes the inviter |
| Revoke                                                                              | Ends it. A closed invitation gives 409 with its state                                                                                                       |
| Signed in with another address                                                      | With the link 403 `WRONG_ACCOUNT`, because its holder knows the invitation anyway. Without it 404                                                           |
| Address confirmed long ago, or for an Admin before the invitation, without the link | 403 `EMAIL_CONFIRMATION_REQUIRED`. The page offers another confirmation email                                                                               |
| Role of the invitation                                                              | Admins can invite Members and Viewers, the Owner also Admins. Never an Owner                                                                                |
| Address not verified                                                                | 403 `EMAIL_NOT_VERIFIED`. Otherwise anybody could register a foreign address and read its invitations                                                       |
| Accepting twice, or a lost answer                                                   | The second request returns the same workspace while the membership exists. It never brings a removed person back                                            |
| Already a member when accepting                                                     | 409 `ALREADY_MEMBER`, the role stays. Invitations never change a role                                                                                       |
| Two people accept at once                                                           | Not possible for two accounts, because addresses are unique. Parallel requests of one person create one membership                                          |
| Revoke and accept at once                                                           | The workspace lock decides. The other one gets an error                                                                                                     |
| Inviter loses the role                                                              | Their invitations that they may no longer send are revoked with it. Getting the role back does not revive them                                              |
| Workspace deleted                                                                   | All open invitations are revoked, also expired ones. A recovery does not bring them back                                                                    |
| Workspace full                                                                      | Inviting gives 409 `MEMBER_LIMIT_REACHED`. Accepting still works, because the invitation holds a place                                                      |
| Limits                                                                              | See the [backend guide](backend.md#limits-for-invitations)                                                                                                  |

- The email uses the existing layout and logo. It names the sender and the workspace, and explains that it can be ignored. It contains no free text, because Nodewatch must not become a tool for unwanted messages. The name of a workspace is the only text that a stranger controls, so it is short and escaped.
- Invitations are deleted 30 days after the end of their period, because they contain addresses of people who may never have joined.
- **Declining** was added in 09.4. It needs an account with the address, and the workspace can invite the person again.

## API

All paths start with `/api/v1`. All endpoints need an access token unless stated otherwise. They do not use the refresh cookie, so they need no `CsrfGuard`. Short lists are arrays, like `GET /auth/sessions`. Lists that can grow, such as members, are `{ items, nextCursor }`.

All of these endpoints are implemented and described in the [backend guide](backend.md#workspaces).

| Endpoint                                                         | Permission            | Success | Specific errors                                                                                                    |
| ---------------------------------------------------------------- | --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| `POST /workspaces`                                               | Verified address      | 201     | `EMAIL_NOT_VERIFIED`                                                                                               |
| `GET /workspaces`                                                | Signed in             | 200     |                                                                                                                    |
| `GET /workspaces/:workspaceId`                                   | `workspace:view`      | 200     |                                                                                                                    |
| `PATCH /workspaces/:workspaceId`                                 | `workspace:manage`    | 200     |                                                                                                                    |
| `POST /workspaces/:workspaceId/delete`                           | `workspace:delete`    | 200     | `INVALID_CURRENT_PASSWORD`, `CONFIRMATION_MISMATCH`                                                                |
| `GET /deleted-workspaces`                                        | Signed in, own only   | 200     |                                                                                                                    |
| `POST /deleted-workspaces/:deletedWorkspaceId/restore`           | Owner, within 30 days | 200     | `INVALID_CURRENT_PASSWORD`, `RECOVERY_PERIOD_OVER`                                                                 |
| `POST /workspaces/:workspaceId/transfer`                         | `ownership:transfer`  | 200     | `INVALID_CURRENT_PASSWORD`, `CONFIRMATION_MISMATCH`, `MEMBER_NOT_FOUND`, `MEMBER_NOT_VERIFIED`, `OWN_MEMBERSHIP`   |
| `POST /workspaces/:workspaceId/leave`                            | Membership only       | 204     | `OWNER_CANNOT_LEAVE`, `OWNER_IS_ONLY_MEMBER`                                                                       |
| `GET /workspaces/:workspaceId/members`                           | `workspace:view`      | 200     |                                                                                                                    |
| `GET /workspaces/:workspaceId/members/:userId`                   | `workspace:view`      | 200     | `MEMBER_NOT_FOUND`                                                                                                 |
| `PATCH /workspaces/:workspaceId/members/:userId`                 | `members:manage`      | 200     | `MEMBER_NOT_FOUND`, `PERMISSION_DENIED` for Admins and the Owner                                                   |
| `DELETE /workspaces/:workspaceId/members/:userId`                | `members:manage`      | 200     | `MEMBER_NOT_FOUND`, `PERMISSION_DENIED` for Admins and the Owner                                                   |
| `GET /workspaces/:workspaceId/invitations`                       | `members:manage`      | 200     |                                                                                                                    |
| `POST /workspaces/:workspaceId/invitations`                      | `members:manage`      | 201     | `ALREADY_MEMBER`, `INVITATION_PENDING`, `MEMBER_LIMIT_REACHED`                                                     |
| `POST /workspaces/:workspaceId/invitations/:invitationId/resend` | `members:manage`      | 200     | `INVITATION_NOT_FOUND`, `ALREADY_MEMBER`, `MEMBER_LIMIT_REACHED`, codes of a closed invitation                     |
| `DELETE /workspaces/:workspaceId/invitations/:invitationId`      | `members:manage`      | 204     | `INVITATION_NOT_FOUND`, codes of a closed invitation                                                               |
| `POST /invitations/preview`                                      | Public, with token    | 200     | `INVALID_TOKEN`, codes of a closed invitation                                                                      |
| `GET /invitations`                                               | Verified address      | 200     | `EMAIL_NOT_VERIFIED`, `EMAIL_CONFIRMATION_REQUIRED`                                                                |
| `POST /invitations/:invitationId/accept`                         | Verified address      | 200     | As above, `INVITATION_NOT_FOUND`, `WRONG_ACCOUNT`, `ALREADY_MEMBER`, `INVALID_TOKEN`, codes of a closed invitation |
| `POST /invitations/:invitationId/decline`                        | Verified address      | 204     | Like accepting, without `ALREADY_MEMBER`                                                                           |

The codes of a closed invitation are 409 `INVITATION_ACCEPTED`, `INVITATION_DECLINED`, `INVITATION_REVOKED` and `INVITATION_EXPIRED`. Every endpoint can also answer 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED`, and 503 `DATABASE_UNAVAILABLE` or `DATABASE_CONFLICT`. Every path with a workspace can answer 404 `WORKSPACE_NOT_FOUND` and 403 `PERMISSION_DENIED`. Creating, inviting, resending and previewing can answer 429 `RATE_LIMITED`.

| Status | Codes                                                                                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `INVALID_CURRENT_PASSWORD`, `CONFIRMATION_MISMATCH`, and `INVALID_TOKEN`, the same for unknown and replaced tokens and for deleted workspaces                                                                       |
| 403    | `PERMISSION_DENIED`, `EMAIL_NOT_VERIFIED`, `EMAIL_CONFIRMATION_REQUIRED`, `WRONG_ACCOUNT`                                                                                                                           |
| 404    | `WORKSPACE_NOT_FOUND`, `MEMBER_NOT_FOUND`, `INVITATION_NOT_FOUND`                                                                                                                                                   |
| 409    | `OWNER_CANNOT_LEAVE`, `OWNER_IS_ONLY_MEMBER`, `OWN_MEMBERSHIP`, `MEMBER_NOT_VERIFIED`, `RECOVERY_PERIOD_OVER`, `ALREADY_MEMBER`, `INVITATION_PENDING`, `MEMBER_LIMIT_REACHED`, and the codes of a closed invitation |
| 429    | `RATE_LIMITED`, `INVITATION_RECENTLY_SENT`, `INVITATION_RECIPIENT_LIMIT`                                                                                                                                            |

```ts
type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

interface WorkspaceResponse {
  id: string;
  name: string;
  /** Of the person who asks. */
  role: Role;
  /** So that the web application needs no copy of the rules. */
  permissions: Permission[];
  createdAt: string;
  updatedAt: string;
}

interface MemberResponse {
  userId: string;
  firstName: string;
  lastName: string;
  /** Null unless the person who asks has `members:view-emails`, or it is their own. */
  email: string | null;
  role: Role;
  joinedAt: string;
}

interface UnassignedWork {
  unassignedTasks: number;
  assetsWithoutOwner: number;
}
```

- `POST` and `PATCH` of workspaces accept `{ name }`, invitations `{ email, role }`, and members `{ role }`. DTOs reject every other field, so nobody can send a `workspaceId` or a role where it is not expected.
- `PATCH` of a member returns the member and the fields of `UnassignedWork`. The contracts that exist are in `packages/shared/src/workspaces.ts` and `invitations.ts`, which are the only source for invitations.
- Creating a workspace is not repeated automatically. After an unknown outcome, the web application loads the list again and shows whether the workspace exists.

## Web application

### Addresses

| Path                                             | Page                                                     |
| ------------------------------------------------ | -------------------------------------------------------- |
| `/app`                                           | Shows nothing itself. Leads to the right place           |
| `/app/start`                                     | Without a workspace: received invitations, or create one |
| `/app/workspaces`                                | All workspaces of the user                               |
| `/app/workspaces/new`                            | Create a workspace                                       |
| `/app/account` and below                         | Account, received invitations and deleted workspaces     |
| `/w/:workspaceId`                                | Overview                                                 |
| `/w/:workspaceId/members`                        | Members, and open invitations for admins                 |
| `/w/:workspaceId/settings` and below             | Name, roles, leaving, transferring and deleting          |
| `/w/:workspaceId/assets`, `/incidents`, `/tasks` | Later phases                                             |
| `/invite`                                        | Link from the email. Public, in `AuthLayout`             |

Invitations are a section of the members page, not a page of their own. Both answer the same question: who has access?

**Implemented** are all addresses up to `/w/:workspaceId`. The start page does not show received invitations yet.

### After signing in

```mermaid
flowchart TD
    A["/app"] --> B{Wanted page known?}
    B -- yes --> C[Open it]
    B -- no --> D{Workspaces?}
    D -- none --> E["/app/start"]
    D -- one --> F[Open it]
    D -- several --> G{Last one still in the list?}
    G -- yes --> F
    G -- no --> H["/app/workspaces"]
```

- **The start page** shows received invitations first and creating a workspace second. Somebody who was invited must not create an empty workspace by mistake. Without a verified address, it explains what is missing and offers another email, and it notices a verification in another tab, as today.
- **The last workspace** is one UUID in `localStorage`. It is checked against the list of the API and removed on signing out. The entry also names the user, and is ignored for another account. It contains no role and no permission. An unknown, deleted or lost workspace leads to the list. The alternative is a column and a write request at each switch, which is worth it only if the choice should follow the user to other devices.
- **Direct links** work through the existing `returnTo`.

### Switching and isolation

The address is the only place that says which workspace is open.

- Every query key starts with `['workspace', userId, workspaceId]`, and only one helper creates these keys. Data of two workspaces can therefore never share an entry.
- The layout of a workspace has the workspace ID as its React key. Switching unmounts all pages, which discards filters, forms and open dialogs, and cancels their requests through their `signal`.
- An answer that arrives late belongs to the key of its own workspace and cannot appear in another one. Changes in progress update only the keys of the workspace in which they started.
- Future WebSocket subscriptions belong to the same layout and end with it. The server checks the membership for every subscription, and must close it when a membership ends.
- Signing out already removes all private queries. This includes workspaces without new code.

### Special situations

| Situation                     | Behavior                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session expired               | As today: sign in, then back to the wanted page                                                                                                                  |
| Removed, or workspace deleted | The next request answers 404 `WORKSPACE_NOT_FOUND`. Remove its queries, load the list, and say "You no longer have access to this workspace, or it was deleted." |
| Role changed                  | 403 `PERMISSION_DENIED`. Load the workspace again, which updates the controls, and explain it. Entered text stays                                                |
| Several tabs                  | Each tab has its own workspace. Lists refresh when a tab gets the focus. No new messages between tabs                                                            |
| Refresh                       | The address contains everything                                                                                                                                  |
| Loading                       | The frame stays, and only the content shows placeholders                                                                                                         |
| Only one member               | The members page explains who can be invited and offers it                                                                                                       |
| Failure                       | Existing error states with "Try again". The page that already loaded stays visible                                                                               |
| Changing a role               | The new role appears after the answer, not before. An access right must not look granted when it is not                                                          |

## Design direction

The existing identity stays: tokens, Geist, Lucide icons, blue only for the main action and the focus, compact and calm surfaces. The Signal dot is never a status.

- **Frame.** Sidebar on large screens and a sheet on small ones, as planned in the [design references](design-references.md#application-frame). It also names planned pages, which cannot be pressed. The first proposal left them out.
- **Switcher.** At the top of the sidebar: name, own role, and a menu with all workspaces, a check at the open one, and "Create workspace". The role is visible because it differs between workspaces. A search field appears only with more than eight. Switching has no animation, because it happens often.
- **Start page.** One column like the pages around an account. One field, one button. No steps, no questions about company size, no pictures.
- **Members.** A table on large screens and a list on small ones. Avatars show initials. No "online" status, because it is not measured. The role is a select field for those who may change it and text for everybody else. Each role is explained in one sentence where it is chosen.
- **Serious actions.** Removing, leaving and deleting use `AlertDialog` and name the consequences. Deleting requires typing the name.
- **The Owner** sees why leaving is not possible and what to do: transfer the workspace first.

| Studied                                                                                                                              | Used                                                                    | Not used                                     |
| ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | -------------------------------------------- |
| [Vercel](https://vercel.com/docs/rbac/managing-team-members)                                                                         | Owner role. Owners cannot simply leave. Leaving belongs to the settings | Several owners                               |
| [GitHub](https://docs.github.com/en/organizations/managing-membership-in-your-organization/inviting-users-to-join-your-organization) | Invitations expire after seven days and can be cancelled and sent again | Teams within organizations                   |
| [Linear](https://linear.app/docs/invite-members)                                                                                     | Members and invitations in one place                                    | Suspended members                            |
| [21st.dev, project switcher](https://21st.dev/@aadixc0de/components/project-switcher)                                                | Switcher as the head of the sidebar                                     | Its style                                    |
| [21st.dev, team directory](https://21st.dev/@infiniterraetincelle/components/team-directory)                                         | Pending people next to members, role directly in the row                | Card grid, colorful avatars, "Active" badges |
| [21st.dev, invite step](https://21st.dev/@olewandowski1/components/onboarding-5)                                                     | Address and role in one row                                             | Steps with a counter, several people at once |

## Security

| Threat                                    | Measure                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Data of another workspace                 | Global guard, workspace ID in every query, composite keys, and tests with foreign IDs for every endpoint |
| Higher role through the request           | Roles come from the database only. DTOs reject unknown fields. The role is read again within the lock    |
| Removed Admin returns                     | Open invitations are revoked together with the role                                                      |
| Finding workspaces or accounts            | Same 404 for all unknown workspaces. Inviting does not reveal accounts                                   |
| Stolen or forwarded invitation            | Verified address required. Digest in the database. Token leaves the address before anything can read it  |
| Mail scanners                             | Opening a link changes nothing. Accepting needs a click                                                  |
| Unwanted messages through Nodewatch       | Limits, verified senders, no free text, short names                                                      |
| Private data in logs                      | IDs only. Never addresses, names of workspaces or tokens                                                 |
| Forgotten authorization on a new endpoint | The API does not start                                                                                   |

Remaining risks: rate limits count per process, and there is no second factor for owners and admins. An owner who loses the account blocks transfer and deletion until an operator helps.

## Performance

- The access check adds one query with two primary key lookups to each request. The session check exists already. Combine or cache them only after measuring a problem. A cache would delay the end of access.
- `GET /workspaces` takes two queries, however many workspaces a user has, and the member list takes one.
- Members have pages of 50 with a cursor and `{ items, nextCursor }`, because the limit of 200 people may grow later. Assets, tasks, incidents and check results should use the same form.
- Measured in 09.3 on a developer machine, with 200 members, 20,000 tasks in the workspace and 20,000 accounts: reading takes 3 to 12 ms, a change of a member 9 to 13 ms, and a transfer 36 ms, mostly for the password. `Task.assigneeId` needs no index at this size.
- Measured in 09.4.1 on a developer machine, with the API and PostgreSQL 17 in a container next to each other, 1,000 workspaces and 50,000 invitations: creating an invitation takes 16 ms, accepting, declining and sending it again 14 ms, revoking 9 ms, and both lists 5 ms. 40 invitations of one workspace at once took 0.6 seconds, because the lock puts them in one line. Deleting a workspace with 199 invitations took 73 ms, about half of it for the password. The search for unsent emails takes 3 ms when there are none. Every lookup of a request uses an index. Only the hourly cleanup reads the whole table, in 10 ms.
- The workspace lock is held for a few short statements, never while an email is sent.
- No Redis, broker, CASL or other new dependency is needed.

## Testing

| Level                    | Content                                                                                                                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain                   | Every role with every permission as a table, who can receive work                                                                                                                      |
| API unit                 | Guard decisions, refusal without a stated permission, the walk through all routes, invitation email with escaped names                                                                 |
| API end-to-end           | Every endpoint for Admin, Member, Viewer, stranger, removed member and guest. IDs of another workspace. Unknown fields. Same answers for known and unknown addresses                   |
| PostgreSQL integration   | New rules, removing a member with open tasks, finished tasks and assets, migration with existing rows                                                                                  |
| Concurrency, real server | Two transfers at once, an Admin acts while being demoted, remove while work is assigned, accept twice, accept and cancel, two invitations for one address, creation that fails halfway |
| Email                    | Content, link, second link after resending, failure of the mail server without losing the invitation                                                                                   |
| Web                      | Choice after signing in, isolation of the cache, late answers after switching, 403 and 404, forms, unverified address                                                                  |
| Browser                  | See below, in Chromium, Firefox and WebKit                                                                                                                                             |
| Accessibility and layout | axe, keyboard and focus in switcher, dialogs and tables, both themes, 320 px to wide screens, 200% zoom                                                                                |
| Regression               | All existing tests, especially sessions and several tabs                                                                                                                               |

Journeys with several people in the browser:

1. The first acceptance test from [workspaces.md](workspaces.md#first-acceptance-test): one person is Admin in Engineering and Viewer in Support. Task and search checks follow in the phases that add them.
2. An Owner invites somebody without an account. The person registers, verifies, accepts and sees only this workspace.
3. An Admin removes somebody who has the workspace open. The next action shows that access has ended.
4. Two tabs show two workspaces. Changing one does not affect the other.
5. The Owner tries to leave, transfers the workspace, and then leaves.
6. A person signed in with another address opens an invitation.

## Implementation plan

Access control moves into the first backend phase, because no workspace endpoint may exist without it. The switcher joins onboarding, because both depend on the same routes and the same choice after signing in. Members and invitations get separate backend phases, because each contains its own concurrency problems.

| Phase | Content                                                                      | Depends on |
| ----- | ---------------------------------------------------------------------------- | ---------- |
| 09.1  | This document                                                                |            |
| 09.2  | Database, access control, create, list and read. **Done**                    | Approval   |
| 09.3  | API for members, roles, ownership, settings, deletion and recovery. **Done** | 09.2       |
| 09.4  | API and email for invitations. **Done**                                      | 09.3       |
| 09.5  | Web: routes, start page, creation, switcher. **Done**                        | 09.2       |
| 09.6  | Web: members and invitations. **Done**                                       | 09.4, 09.5 |
| 09.7  | Web: settings and account. **Done**                                          | 09.3, 09.5 |
| 09.8  | Integration, security and final checks                                       | All        |

### 09.2 — Foundation and access control (done)

- **Objective:** the first workspace endpoints, protected from the beginning.
- **Scope:** migration for `Workspace`, `Membership` and `WorkspaceEvent`. First code in `packages/domain` with build, types and tests. Global guard, both decorators, check of all routes. `POST /workspaces`, `GET /workspaces`, `GET /workspaces/:workspaceId`.
- **Files:** `packages/db/prisma`, `packages/db/scripts/constraints.mjs`, `packages/domain/src`, `packages/shared/src/workspaces.ts`, `apps/api/src/modules/workspaces`, root scripts that build packages.
- **Accepted when:** creation is atomic, an unverified user gets 403, a stranger gets 404, a route without a permission is refused, and `db:verify` passes.
- **Tests:** domain table, guard, route walk, end-to-end with two workspaces, migration with existing rows, a failure in the middle of creation.
- **By hand:** create two workspaces in Swagger with one account, and read one of them with another account.

### 09.3 — Members and settings, API (done)

- **Objective:** safe changes of membership.
- **Scope:** member list, role changes, removal, leaving, transfer of the ownership, renaming, deletion, recovery, unassigning work, events.
- **Files:** `apps/api/src/modules/workspaces`, `packages/domain/src`, `packages/db/src/errors.ts` for foreign key errors.
- **Accepted when:** no order of parallel requests gives a removed or demoted person another change, Admins cannot touch Admins or the Owner, and a member with finished tasks can be removed.
- **Tests:** all concurrency cases for members on a real server, repeated many times.
- **By hand:** promote, demote and remove in Swagger. Try each as Admin and as Owner.

### 09.4 — Invitations, API (done)

- **Objective:** the complete lifecycle.
- **Scope:** migration, all invitation endpoints, email template, limits, cleanup, cancelling when the sender loses the Admin role. Move `token.ts` out of `modules/auth`, because both modules need it.
- **Files:** `apps/api/src/modules/workspaces/invitations`, `modules/mail/templates/workspace-invitation.ts`, `apps/api/.env.example` for the period.
- **Accepted when:** every row of the table with the rules has a test.
- **Tests:** lifecycle, parallel requests, same answers for known and unknown addresses, email content, logs without addresses.
- **By hand:** invite an invented address and follow the message in Mailpit.

### 09.5 — Onboarding and switcher (done)

The phase was split. 09.5.1 explored the design, and 09.5.2 built the application. Three things differ from this plan: `/w/:workspaceId` is an overview and does not lead to the members, `WorkspaceLayout` loads the workspace again when somebody returns to the tab, and planned pages are visible.

- **Objective:** a signed-in user always arrives at the right place.
- **Scope:** routes, frame with sidebar, choice after signing in, start page, creation, list, switcher, move of the account page, isolation of queries.
- **Files:** `apps/web/src/app/router`, `layouts/workspace-layout.tsx`, `features/workspaces`, `lib/workspaces`, `pages`.
- **Accepted when:** switching never shows data of the previous workspace, also with late answers, and public pages still send no authentication request.
- **Tests:** choice after signing in, cache, browser journeys 1 and 4, layouts and axe. Received invitations follow in 09.6.
- **By hand:** create two workspaces, switch, reload, use the back button and two tabs.

### 09.6 — Members and invitations (done)

[Members and invitations](members-and-invitations.md) describes the result. Two things differ from this plan: leaving a workspace is part of this phase and on the members page, and received invitations are also on the list of workspaces and in the switcher.

- **Objective:** a team can be built without Swagger.
- **Scope:** members page, inviting, resending, cancelling, `/invite`, received invitations on the start page.
- **Files:** `features/members`, `features/invitations`, `pages/invite-page.tsx`, `lib/link-token.ts`.
- **Accepted when:** a new person gets from the email to the workspace without opening it a second time.
- **Tests:** browser journeys 2, 3 and 6, texts for all errors, keyboard.
- **By hand:** complete an invitation with two browsers and Mailpit.

### 09.7 — Settings and account (done)

- **Objective:** everything about a workspace and an account can be managed.
- **Scope:** renaming, transferring, deleting. Account page with sessions and password change, whose endpoints exist already.
- **Files:** `features/workspace-settings`, `features/auth`, `features/members`, `features/workspaces`, `pages`. See [settings](settings.md).
- **Accepted when:** deleting requires the name and leads to another workspace or the start page.
- **Tests:** browser journey 5, sessions of other devices, password change.
- **By hand:** delete a workspace while it is open in another browser.

### 09.8 — Final checks

- **Objective:** evidence instead of assumptions.
- **Scope:** security review of every endpoint, all journeys in three browsers, accessibility, clean installation, documentation. No new features.
- **Accepted when:** all checks pass repeatedly, and [workspaces.md](workspaces.md) describes what exists.
- **By hand:** the first acceptance test with two people.

These limitations remain from 09.6. Phase 09.8 decides about each one, and fixes it or accepts it:

- With text of twice the normal size on a screen of 320 pixels, pages of the application and `/invite` scroll sideways by up to 38 pixels.
- Nobody has tested the pages with a screen reader or on a real phone yet. The checks so far used axe, the keyboard and emulated touch screens in Chromium.
- axe notes that an open menu is outside of the landmarks of the page. Radix places it there. This is a recommendation and no violation of WCAG.
- An address that leads directly to the invitations of a workspace also loads the list of members, which is one request too many.
- After a reload of `/invite`, somebody without an account needs the email again.
- The first file is larger than 500 kB before compression. See the [size warning](frontend.md#routing).
- The shutdown of the API with `SIGTERM` is tested only on Linux, because Windows has no such signal.

## Decisions of the review

| #   | Question                                               | Decision                                                                                        |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 1   | Can an invitation be accepted without the link?        | Yes, inside the account with the verified address, with safeguards against old addresses        |
| 2   | How is a workspace deleted?                            | Hidden at once, by the Owner only and with a confirmation. The Owner can recover it for 30 days |
| 3   | Is there an owner above the admins?                    | Yes, exactly one. This replaced the proposal of equal admins                                    |
| 4   | Do events get a table now?                             | Yes, append-only and without a page                                                             |
| 5   | What happens to the work of removed or demoted people? | It is unassigned in the same transaction, and the history stays                                 |
| 6   | Who sees the email addresses of members?               | Owner and Admins. Everybody sees their own. The server decides                                  |
| 7   | Where is the last workspace remembered?                | `localStorage`, only the ID and for one user. Checked by the server                             |
| 8   | Is the changed order of the phases accepted?           | Yes                                                                                             |
