# Members and invitations

This guide describes the pages for the people of a workspace and for people who are invited to one. [Workspaces and permissions](workspaces.md) contains the rules, the [application guide](application.md) the frame around the pages, and the [backend guide](backend.md) the endpoints. The web application decides nothing about access. It shows what the API allows, and explains what the API refuses.

**State:** Members can be found, given another role and removed. People can leave a workspace, be invited, and accept or decline with or without the link. Transferring the ownership, deleting and restoring a workspace exist only in the API.

## Members

`/w/:workspaceId/members` is open to everybody in the workspace. Owners and Admins also have the view **Invitations** there.

| Part of the address | Meaning                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| `?view=invitations` | The other view. Ignored without the permission `members:manage`         |
| `?member=<ID>`      | The details of a member. They open for everybody who can see the member |

The text of the search and the filter for the role are not in the address, because somebody can search for an email address, and addresses stay in the history.

- **What is shown.** Name, role, the day of joining, and the email address if the API sends it. It does so for Owners and Admins, and for the own account. There is no online status, activity or number of tasks, because nothing measures them.
- **Search.** The API searches, a quarter of a second after the last key. Members and Viewers search names only, and the field says so. A new search cancels the one before, and the previous rows stay until the answer is there.
- **Pages.** 50 members load at once, and the others with **Show more members**. The page names no total, because the API does not tell it.
- **Details** open in a panel beside the list. The list keeps its search, rows and position, and the focus returns to the name. Closing goes back in the history, so the back button never opens them again.

### Changing roles, removing and leaving

What appears depends on `mayManage(role)` of `useCurrentWorkspace`, which uses the permissions from the API. The rules are in the [role matrix](workspaces.md#role-matrix).

- **Nothing in advance.** The list changes only after the API has confirmed it. The dialog stays open until then, and further clicks do nothing.
- **Consequences first.** The dialogs name what the person loses. Afterwards a message says how many tasks and assets have nobody responsible now, as the API counted them.
- **Lost answers.** The change is never sent again. The page asks once whether it was made (`withKnownOutcome`), and otherwise says that it is not known.
- **Leaving** is a button on the page and an action in the own row. The page then opens another workspace, or the start page if there is none. The data of the old one is removed. The Owner reads why leaving is not possible, with a link to the [transfer](settings.md#transferring-the-ownership).

## Inviting

The dialog asks for one address and a role, and offers only roles that the user may give. The API creates the invitation and sends the email afterwards, so the message says that somebody **is invited**, and never that an email arrived.

The view **Invitations** keeps two things apart:

| Status of the invitation | Meaning                                       |
| ------------------------ | --------------------------------------------- |
| Open                     | Can be accepted until the day that is shown   |
| Expired                  | Can be sent again, which starts a new period  |
| Accepted, Declined       | The person has answered                       |
| Revoked                  | Taken back, or its sender lost the permission |

| What happened to the email            | API                  | Meaning                                                                                                |
| ------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| Email waits to be sent, is being sent | `PENDING`, `SENDING` | The API sends it, also after an outage of the mail server                                              |
| Email handed to the mail server       | `SENT`               | The mail server took it. Nobody knows whether it reached the inbox                                     |
| Email not sent                        | `FAILED`             | The mail server refused it, most often because of the address                                          |
| Email not confirmed                   | `UNKNOWN`            | The connection broke at the last moment. It may have arrived, so nothing is sent again without a click |

The state of the email is shown only while the invitation is open.

- **Looking again.** While an email is on its way, the page asks after 1, 2, 4, 8, 15 and 30 seconds and then stops (`delivery-watch.ts`). Another filter starts again. It pauses while the tab is hidden. **Refresh** asks at any time.
- **Sending again** makes the link of the earlier email useless at once. The API allows it a minute after the last email, and the button counts down to that time.
- **Revoking** asks for a confirmation. If somebody accepted a moment earlier, they stay a member.

## Being invited

An invitation belongs to an address. The link shows what it is about, but only the account with this verified address can answer.

### With the link

The email leads to `/invite?token=…`. The page is public. It shows the workspace, the role, the inviter, the invited address and the last day, and nothing else about the workspace. Opening it changes nothing.

| Who opens it                      | Page                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Somebody without a session        | **Sign in to accept** and **Create an account**. Both lead back to `/invite`                         |
| The invited account, verified     | **Accept** and **Decline**                                                                           |
| The invited account, not verified | The request for another verification email. The page continues when the address is verified          |
| Another account                   | Names both addresses. **Sign out and switch** leads to the form, and then to the list of invitations |
| Anybody, with a closed invitation | Whether it was accepted, declined, revoked or has expired                                            |
| Anybody, with an unknown link     | "This link doesn't work". Leads to the open invitations in the account                               |
| Anybody without a link            | Signed in: the received invitations. Otherwise the hint to open the email again, or to sign in       |

**Token.** It is treated like [the one for the verification](frontend-authentication.md#email-verification): `lib/link-token.ts` takes it out of the address before the router starts, and it exists only there.

- `returnTo` contains only `/invite`. The token waits in the memory of the tab, so a new person gets from the email to the workspace without opening it again. The registration continues in the same tab.
- It is sent only in the body of `POST /invitations/preview` and of the answer.
- It is forgotten after an answer, after a rejection, and when the session ends or another account signs in. It stays after a lost connection, because trying again is safe.
- A reload forgets it on purpose. The page then leads to the list of open invitations, after signing in if necessary.

### Without the link

Open invitations for the verified address are on the start page above the form for a workspace, on the list of workspaces, and as a link in the switcher, which asks for them only when it opens.

| Answer of the API                          | What the user sees                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| List                                       | Workspace, role, inviter, last day, **Accept** and **Decline**                                                                                   |
| An entry has `confirmationRequired`        | No **Accept**, but the request for a confirmation email. Becoming an Admin needs a proof of the address that is newer than the latest invitation |
| `EMAIL_CONFIRMATION_REQUIRED` for the list | The same request. The text does not say that there are invitations, because the API does not either                                              |

The confirmation email leads to `/verify-email`. The page never computes from its own clock what is still valid. It asks the API again when somebody comes back to the tab.

### Afterwards

Accepting puts the workspace into the list, opens it and names the role that the API returned. Accepting twice, also in two tabs, leads to one membership and the same workspace. Declining asks once more, because a new invitation is needed afterwards. If the workspace is full, the invitation stays valid.

## Changes by others

There is no polling except for emails on their way.

| Meanwhile                                | What happens                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The user has lost a permission           | The attempt is refused and explained. The role is loaded, and the controls and addresses disappear |
| The member was removed                   | The details say so, and the row disappears                                                         |
| The workspace was deleted                | The page says that it is not available, and everything about it is removed                         |
| The invitation was revoked or sent again | Accepting is refused, and the page says why                                                        |
| Another tab was faster                   | Both arrive in the workspace                                                                       |

Lists with and without addresses have different keys in the cache. When the role changes, everything else about the workspace is removed, so an address cannot stay after the permission for it has gone.

## Structure

| Part                                | Responsibility                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| `features/members/`                 | Requests, table, details, and the dialogs for roles, removing and leaving            |
| `features/invitations/`             | Dialog and list for managers, and the link, the list and the answers for the invited |
| `pages/members-page.tsx`            | Puts both together. Features do not import each other                                |
| `pages/invite-page.tsx`             | The page behind the link                                                             |
| `pages/received-invitations.tsx`    | Received invitations with the request for a confirmation                             |
| `lib/workspaces/workspace-cache.ts` | Keys, and what is removed or loaded again after a change                             |
| `lib/outcome.ts`                    | One attempt, and one look after a lost answer                                        |
| `lib/use-single-mutation.ts`        | Ignores a second click, also before the first one is visible                         |

## Tests

- `src/app/members.test.tsx` and `invite.test.tsx` cover the pages with a fake API (`src/test/fake-team.ts`), above all late, lost and refused answers.
- `tests/browser/tests/members.test.ts` and `invitations.test.ts` cover the journeys with the real API, database and mail server. See [browser tests](browser-tests.md).

### Trying it by hand

You need two people. Use a normal and a private window, because the tabs of one window share the session. All emails arrive at `http://localhost:8025`.

1. Start everything as in the [authentication guide](frontend-authentication.md#trying-it-by-hand). In the first window, register and verify `ann@example.com` and create a workspace.
2. Open **Members** and choose **Invite**. Enter `bob@example.com` and the role Member. Open **Invitations**. After a moment, the email was handed to the mail server.
3. In the private window, open the link from the email. The address bar shows no token. Choose **Create an account** and register `bob@example.com`. Verify the address in a second tab of this window, return to the first one and sign in. The invitation is still there. Accept it.
4. In the first window, return to **Members**. Change Bob to Viewer. In the private window, switch to another tab and back. The role has changed, and the addresses of others were never visible.
5. Invite `cleo@example.com`, wait a minute and send it again. The link in the first email does not work any more. Open the second one in the private window. It names both accounts and offers to switch.
6. Invite Bob to a second workspace as Admin. He finds it in the switcher. Accepting there needs a fresh confirmation, and accepting with the link does not.
7. Remove Bob while his window shows the members. When he returns to it, the page is not available any more. Try **Leave workspace** as Ann, too.

`npm.cmd` replaces `npm` in PowerShell if it does not run scripts. An account can create 20 invitations within 15 minutes.

## Known limitations

Phase [09.8](workspace-architecture.md#098--final-checks) reviews the ones that can be improved.

- Other people's changes appear when somebody returns to the tab, not at once.
- People are not told that they were removed. Messages follow with the notifications.
- Whether an email arrived cannot be known. The mail server only says that it took it.
- After a reload of `/invite`, somebody who has no account needs the email again to see the invitation before registering.
- The Owner cannot hand over the workspace in the application yet.
- With text of twice the normal size on a screen of 320 pixels, pages scroll sideways a little. From 375 pixels, everything fits.
