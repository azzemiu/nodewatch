# Settings, ownership and recovery

This guide describes the settings of a workspace and of an account in the web application. The rules behind them are in [workspaces and permissions](workspaces.md) and [authentication](authentication.md). The [application guide](application.md) covers the frame around the pages.

**State:** Implemented. The API did not change for these pages. What it cannot do yet is listed [below](#missing-in-the-api).

## Addresses

| Path                                   | Page                                                            |
| -------------------------------------- | --------------------------------------------------------------- |
| `/w/:workspaceId/settings`             | General: name, identifier, date of creation, own role and owner |
| `/w/:workspaceId/settings/roles`       | Roles and permissions                                           |
| `/w/:workspaceId/settings/danger-zone` | Leaving, transferring the ownership and deleting                |
| `/app/account`                         | Profile, email status and signing out                           |
| `/app/account/security`                | Password and sessions                                           |
| `/app/account/appearance`              | Theme, density and sidebar                                      |
| `/app/account/invitations`             | Received invitations                                            |
| `/app/account/deleted-workspaces`      | Workspaces that can still be restored                           |

The pages of the account need no workspace, so somebody who has deleted the last one still finds it.

## Who sees what

| Part                      | Owner         | Admin | Member | Viewer |
| ------------------------- | ------------- | ----- | ------ | ------ |
| Name                      | Edits         | Edits | Reads  | Reads  |
| Identifier, owner, roles  | Reads         | Reads | Reads  | Reads  |
| Leaving                   | Reads why not | Yes   | Yes    | Yes    |
| Transferring and deleting | Yes           | No    | No     | No     |

The pages ask `may(permission)`, and the API checks every request again. Somebody whose role changes while a dialog is open reads the reason in place of the form.

### The table of roles

`RoleMatrix` compares the roles with `permissionsOf` and `canManageRole` from `@nodewatch/domain`, which the API uses as well. `permission-texts.ts` contains only words, and a test fails when a permission of the domain has none. For the own role, the page shows the permissions from the API. **Use the domain package in the web application only to explain rules.** What a user may do comes from `may` and `mayManage`.

Groups without pages, such as tasks, are marked as planned.

## Renaming

The field shows the current name until somebody types. The rules are in `lib/workspaces/workspace-rules.ts`.

- The new name appears after the API has confirmed it, in the sidebar, the switcher, the list and the open page.
- When somebody else renames the workspace meanwhile, the text stays, and a hint names the current name.
- Leaving the page with an unsaved name asks first. The browser asks before it closes or reloads the page.

## Transferring the ownership

1. The Owner searches a member. Every role can be chosen.
2. The dialog names the consequences: the member becomes the Owner, the old Owner becomes an Admin, open invitations for admins that the old Owner has sent are revoked, and only the new Owner can reverse it.
3. The name of the workspace and the password confirm it.

The list of members does not say who has a verified address, so the API decides. A refusal leads back to the first step.

## Deleting and restoring

Deleting asks for the name and the password. Everybody loses access at once, and open invitations are revoked. The page then opens another workspace or the start page, and a message names the deadline from the API.

The Owner can restore the workspace for 30 days with the password, including members and roles. Revoked invitations stay revoked. The remaining days on the page are only a help, because the clock of a computer can be wrong. There is no page and no button for a final deletion.

## Serious changes

Transferring, deleting, restoring and changing the password use `useSeriousAction`, like signing out all other sessions, which needs no password. The first three use `SeriousDialog` with `SeriousForm`. Use the same parts for further changes that need the password.

- **Entries** stay in their fields. They are read when the form is sent, and never reach state, caches, storage, addresses or logs. The fields are emptied when the dialog closes, also while it still fades.
- **Once.** Further clicks, a held Enter key and a closing dialog send nothing.
- **Unknown outcome.** When the answer gets lost, the application looks once whether the change was made. If that fails too, the only way on is **Check the result**. Closing the dialog does not forget this. Nothing is ever sent again by itself.
- **Limits.** The API allows 10 confirmations with the password in 15 minutes for each account. The dialog then waits for the time in `Retry-After`.

| Change       | How the result is found                                                   |
| ------------ | ------------------------------------------------------------------------- |
| Renaming     | The workspace has the new name                                            |
| Transferring | The chosen member is the Owner                                            |
| Deleting     | The workspace is in the list of deleted ones                              |
| Restoring    | The workspace can be opened. This also counts when another tab was faster |
| Password     | The session has ended                                                     |

## The account

- **Name.** **Edit** opens two fields in the place of the name. The old name stays everywhere until the API has confirmed the new one. Then the profile, the sidebar and its initials change, and the members and details of all workspaces are loaded again. Escape and **Cancel** discard the entry, and leaving the page asks first.
- **Email address.** It is shown and cannot be changed yet.
- **Password.** A change ends all sessions, also the current one. The sign-in page then says why. Forgetting the old password leads to the [recovery](frontend-authentication.md).
- **Sessions.** The current one comes first. **Sign out** ends one other session, **Sign out all other sessions** keeps only this one, and **Sign out everywhere** also ends this one. The [authentication guide](authentication.md#sessions) explains the differences. The name and the kind of a device come from what its browser claims at sign-in, and nothing else is collected. What it does not say is shown as unknown. The last activity is the latest renewal of the session, not the latest click.
- **Appearance** is kept in the browser. The button of the sidebar and the setting share `features/theme/sidebar.ts`, and all tabs follow.

### Missing in the API

These need new endpoints and a separate approval. The pages do not pretend to have them.

| Capability                          | Recommended contract                                                                                                        | Session and security                                                                                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Changing the email address          | `POST /auth/change-email` with `newEmail` and `currentPassword`, always 202. `POST /auth/confirm-email-change` with a token | Password, and a link to the new address that works once. The old address stays until then and gets a message. Same answer for addresses that are taken. Ends other sessions, and invitations to the old address stop matching |
| Second factor, deleting the account | To be designed                                                                                                              | Out of scope. An Owner must not be able to leave a workspace behind without an owner                                                                                                                                          |

Messages about security, for example about a new sign-in or a new name, do not exist either. Only a new password sends one.

### Lost answers

After a lost connection, the application looks at the current state before it offers another attempt:

| Change                                  | What is checked                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Name                                    | Whether the account has the new name                                                                   |
| One session, all other sessions         | Whether the sessions that were listed before are gone. A session that started meanwhile does not count |
| Password, transfer, deletion, restoring | See [serious changes](#serious-changes)                                                                |

If this fails too, only **Check the result** is offered for sessions and serious changes. Saving the same name again is harmless. After a reload, the page shows what the API has stored.

### Other tabs and browsers

| Change                         | Other tabs of this browser                                          | Other browsers                   |
| ------------------------------ | ------------------------------------------------------------------- | -------------------------------- |
| Name                           | At once                                                             | When somebody returns to the tab |
| Appearance                     | At once                                                             | Not shared                       |
| A session was ended            | Lists are loaded again at once                                      | Signed out with the next request |
| Signing out, another account   | At once                                                             | Not affected                     |
| Ownership, deletion, restoring | When somebody returns to the tab, or when the API refuses something | The same                         |

Nothing asks the API regularly.

## Tests

- `src/app/settings.test.tsx` and `account.test.tsx` cover the pages with a fake API: roles, errors, lost answers, several submissions and entries that must disappear.
- `tests/browser/tests/settings.test.ts`, `ownership.test.ts`, `deletion.test.ts`, `account.test.ts` and `profile-and-sessions.test.ts` cover the journeys with the real API. They compare the result with the database, and use only accounts of their own.

### Trying it by hand

Use invented accounts and a workspace made for this. Never try it with one that you need.

1. Start everything as in the [authentication guide](frontend-authentication.md#trying-it-by-hand). Register two people in two browsers, and verify both addresses in Mailpit.
2. As the first person, create a workspace called "Disposable", and [invite the second](members-and-invitations.md#trying-it-by-hand) as a Viewer.
3. Open **Settings**, change the name, and look at the sidebar. Type another name and click **Overview** without saving.
4. In **Danger zone**, transfer the ownership to the second person. Try a wrong name and a wrong password first. You are an Admin afterwards.
5. As the second person, come back to the tab. The controls of the Owner are there. Invite a third address, and delete the workspace.
6. The first person comes back to the tab and reads that the workspace is not available.
7. As the second person, open **Your account**, **Deleted workspaces**, and restore it. The invitation stays revoked.
8. In **Your account**, choose **Edit**, change the name and save. Look at the sidebar and at **Members**. The other person sees it after returning to the tab.
9. Sign in as the same person in a third browser. In **Security**, choose **Sign out all other sessions**. The third browser asks to sign in with its next action, and this one stays.

## Known limitations

- Changes by others are noticed when somebody returns to the tab, or when the API refuses something.
- The API does not say which members have a verified address before a transfer, because this is private. The dialog explains the condition, and names it again when the API refuses the transfer.
- An unknown outcome is forgotten when the page is reloaded. The page then shows the current state of the API.
- With a text size of 200 % on a very narrow phone, the table of roles scrolls sideways inside its frame. The page does not, and the keyboard can scroll the frame.

The [technical debt](technical-debt.md) says what is planned for them.
