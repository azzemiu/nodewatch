# Workspaces and permissions

A workspace contains the people, infrastructure and work of one IT team. It is the tenant boundary. One account may have different roles in different workspaces. A workspace contains one shared board in the MVP. Filters such as My tasks and Unassigned are views of that board. A separate organization hierarchy can wait until multiple teams need shared administration.

**State:** The API can create, rename, delete and restore workspaces, manage members, transfer the ownership, and invite people by email. The [application](application.md) can create, list, open and switch workspaces, manage [members and invitations](members-and-invitations.md), leave a workspace, and accept or decline invitations. The [settings](settings.md) rename, transfer, delete and restore them. The [workspace architecture](workspace-architecture.md) explains the design.

## Implemented

- **Creating.** A signed-in user with a verified address creates a workspace and becomes its **Owner**.
- **Access.** Users see only their own active workspaces. Unknown, deleted and foreign workspaces give the same answer. Membership and role are read from the database on every request. A role sent by a client is never used.
- **Switching.** The address decides which workspace is open. Switching discards the pages, filters and requests of the previous one.
- **Roles.** Admins manage Members and Viewers. The Owner also manages Admins. Nobody can change their own role or the Owner.
- **Removing and leaving.** The access ends at once. All tasks and assets of the person become unassigned, and their invitations that nobody has accepted are revoked. The account, its sessions and its other workspaces are not affected.
- **Becoming a Viewer.** Unfinished tasks and all assets become unassigned. Finished tasks keep their assignee. The database refuses new work for Viewers.
- **Transfer.** The Owner makes another member with a verified address the Owner, and becomes an Admin. This needs the name of the workspace and the password. Every workspace has exactly one Owner, which the database enforces.
- **Leaving as the Owner** is not possible before a transfer. The only member of a workspace deletes it instead.
- **Deleting.** Only the Owner can do it, with the name of the workspace and the password. Everybody loses access at once.
- **Restoring.** Only the Owner can find and restore a deleted workspace, for 30 days and with the password. All members, roles and content return. A permanent deletion is not planned yet, so older workspaces stay in the database, but cannot be restored through the API.
- **Inviting.** The Owner invites Admins, Members and Viewers, and Admins invite Members and Viewers. An invitation belongs to an address and ends after 7 days. Owners and Admins can send it again, which replaces the link, or revoke it.
- **Joining.** Only the account with the invited and verified address can accept or decline, with or without the link. Without it, the address must have been confirmed within 90 days, and to become an Admin after the invitation was sent. Opening the link changes nothing. An invitation works once, and never changes the role of a member.
- **Losing a role** also revokes the invitations that the person sent and may no longer send. Deleting a workspace revokes all its invitations, and restoring it does not bring them back.
- **Limit.** A workspace has at most 200 people, including pending invitations. `WORKSPACE_MAX_PEOPLE` changes it.
- **History.** Each of these changes is saved together with an entry that cannot be changed. Nobody can read the history in the application yet.

## Planned

1. **Messages** about a removal, a transfer or a deletion follow with the notifications.
2. **Subscriptions** for live updates end when somebody switches the workspace. The membership is checked for every subscription.

## Role matrix

The rules are implemented in `packages/domain`. The API applies them to workspaces, members, invitations and assets. The other features follow in later phases. Technical details are addresses, serial numbers, external inventory numbers, specifications, descriptions, locations, tags and relationships. The [asset architecture](assets-architecture.md#permissions) lists every field.

| Action                                             | Owner | Admin | Member | Viewer |
| -------------------------------------------------- | ----- | ----- | ------ | ------ |
| View assets, checks, incidents, board and comments | Yes   | Yes   | Yes    | Yes    |
| See technical details of assets                    | Yes   | Yes   | Yes    | No     |
| See names and roles of members                     | Yes   | Yes   | Yes    | Yes    |
| Manage own notifications                           | Yes   | Yes   | Yes    | Yes    |
| Create tasks, comment and change assignee          | Yes   | Yes   | Yes    | No     |
| Acknowledge and resolve incidents                  | Yes   | Yes   | Yes    | No     |
| Receive tasks and own assets                       | Yes   | Yes   | Yes    | No     |
| Configure assets, monitors and owners              | Yes   | Yes   | No     | No     |
| Delete comments of others                          | Yes   | Yes   | No     | No     |
| Change workspace settings                          | Yes   | Yes   | No     | No     |
| See email addresses of other members               | Yes   | Yes   | No     | No     |
| Invite and manage Members and Viewers              | Yes   | Yes   | No     | No     |
| Appoint, demote and remove Admins                  | Yes   | No    | No     | No     |
| Transfer the ownership                             | Yes   | No    | No     | No     |
| Delete and recover the workspace                   | Yes   | No    | No     | No     |

Nobody can change or remove the Owner except through a transfer. Roles describe permissions, not job titles.

## First acceptance test

One account is an Admin in Engineering and a Viewer in Support. It can create a task in Engineering but receives a forbidden response for the same action in Support. A second account belonging only to Support cannot fetch an Engineering task by its ID, discover it in search or receive its live updates. A task cannot reference an asset in another workspace, even through a direct database write.
