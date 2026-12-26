# Workspaces and permissions

A workspace contains the people, infrastructure and work of one IT team. It is the tenant boundary. One account may have different roles in different workspaces. A workspace contains one shared board in the MVP. Filters such as My tasks and Unassigned are views of that board. A separate organization hierarchy can wait until multiple teams need shared administration.

## Lifecycle

1. An authenticated user chooses **Create workspace** and enters a name. The server creates the workspace and the creator's Admin membership together.
2. An Admin selects **Invite member**, provides an email address and chooses a role. The recipient signs in with that verified email and accepts the invitation. Invitations expire, are single-use and can be revoked.
3. **Switch workspace** resets all active filters, queries and subscriptions. Recheck membership on every request and every subscription. Never trust a role sent by a browser.
4. Removing a member invalidates their workspace access. Unassign their open work and notify the remaining admins. Keep a history of prior actions. Reject removing or demoting the last Admin, even if two requests arrive at once.

## Role matrix

| Action                                    | Admin | Member | Viewer |
| ----------------------------------------- | ----- | ------ | ------ |
| View assets, checks, incidents and board  | Yes   | Yes    | Yes    |
| Create tasks, comment and change assignee | Yes   | Yes    | No     |
| Acknowledge and resolve incidents         | Yes   | Yes    | No     |
| Configure assets, monitors and owners     | Yes   | No     | No     |
| Invite members and change roles           | Yes   | No     | No     |
| Change workspace settings                 | Yes   | No     | No     |

Assign work only to an active Admin or Member of the same workspace. All members can manage their own notification read state. Roles describe permissions, not job titles.

## First acceptance test

One account is an Admin in Engineering and a Viewer in Support. It can create a task in Engineering but receives a forbidden response for the same action in Support. A second account belonging only to Support cannot fetch an Engineering task by its ID, discover it in search or receive its live updates. A task cannot reference an asset in another workspace, even through a direct database write.
