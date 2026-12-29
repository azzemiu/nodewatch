# Application

This guide describes the part of the web application behind the sign-in: its frame, the workspaces and how their data stays apart. The [frontend guide](frontend.md) covers the foundation, the [frontend authentication guide](frontend-authentication.md) the sessions, and [workspaces and permissions](workspaces.md) the rules.

**State:** Users can create workspaces, open them, switch between them, see their role, and set the appearance. They can manage [members and invitations](members-and-invitations.md), accept invitations, and use the [settings](settings.md) of a workspace and of their account. There are no pages for assets, incidents, tasks or notifications yet. The navigation names them as planned.

## Addresses

| Path                         | Page                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `/app`                       | Shows nothing itself. Leads to the right place                                                    |
| `/app/start`                 | For people without a workspace: received invitations and the form, or the way to verify the email |
| `/app/workspaces`            | All workspaces of the user, and received invitations                                              |
| `/app/workspaces/new`        | Create a workspace                                                                                |
| `/app/account/…`             | [The account](settings.md#the-account), with a page for each part                                 |
| `/w/:workspaceId`            | Overview: role, what it means and the date of creation                                            |
| `/w/:workspaceId/members`    | [Members and invitations](members-and-invitations.md)                                             |
| `/w/:workspaceId/settings/…` | [Settings](settings.md#addresses) of the workspace                                                |
| Other, below both            | Page not found, inside the frame                                                                  |

`/app` opens the last workspace if the API still lists it, otherwise the only one, otherwise the list, and without any workspace the start page. All these redirects replace the entry in the history, so the back button never returns to them.

After signing in, `returnTo` leads to the wanted page. The rules for safe addresses are [unchanged](frontend-authentication.md#route-protection).

## Structure

| Part                                         | Responsibility                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `layouts/app/`                               | Frame: sidebar, bar and menu on phones, menu of the account, destinations               |
| `layouts/workspace-layout.tsx`               | Loads the workspace in the address for its pages, and shows why it is missing           |
| `lib/workspaces/`                            | Requests, cache keys, creation, the last workspace, names of the roles                  |
| `features/workspaces/`                       | Form, switcher, list and deleted workspaces                                             |
| `features/members/`, `features/invitations/` | [People of a workspace](members-and-invitations.md), and people who are invited         |
| `features/workspace-settings/`               | [Name, roles and deletion](settings.md)                                                 |
| `features/theme/`                            | Theme, density, sidebar and their controls                                              |
| `components/shared/`                         | `AppPage`, `Panel`, `PagePlaceholder`, `Notice`, `Hint`, and parts of lists and dialogs |

Nothing here comes from the [prototypes](design-system.md#application-concepts). They stay in `src/dev`, with their own components and invented data.

## Frame

`AppLayout` stays while the pages change. The guard is inside, so the frame is also there while the session is checked, but without anything about a person. The navigation is built again when the user changes.

- **Large windows** have a sidebar with labels, windows below 1280 px one with icons only. The button at its bottom or Ctrl+B (⌘B) changes it. The browser keeps the choice, separately for both kinds of windows.
- **Below 768 px**, a bar shows the workspace, and the button **Menu** opens everything else.
- **Destinations** are in `destinations.ts`. An entry without a path is planned. It is a text with the word "Planned", and neither a link nor a button. Give it a path together with its page.
- **Workspace.** The navigation belongs to the workspace in the address. Pages about the person have none, so it keeps the one that this tab showed last.
- **Focus.** After a navigation, the focus is on the page, also when the link was in a menu. Closing a menu gives it back to its button.

**Messages.** `AppLayout` contains the only `Toaster`. Use `toast` for what was done, and never for a problem that somebody has to solve, because it disappears. All messages go away when the user changes.

`Hint` names a button that shows only its icon. It stands directly around the `<button>` or `<a>`, never around a component that sets its own `onClick`. Menus and hints close without an animation, because while they fade they still take clicks.

## The open workspace

The address alone decides which workspace is open. There is no other state for it, so several tabs can show different ones.

- `useCurrentWorkspace()` returns the workspace, `may(permission)` and `mayManage(role)` inside `WorkspaceLayout`.
- **Permissions** come from the API with every workspace. The web application has no table of roles of its own. The page that [explains the roles](settings.md#the-table-of-roles) reads them from `packages/domain`. `may` only decides what is shown, and the API checks every request.
- **Missing.** Unknown, deleted, foreign and malformed IDs give the same page, as the API gives the same answer. It never says which one it was.
- **The last workspace** is in `localStorage` as `nodewatch-last-workspace`, with the ID of the user and of the workspace. It holds no name and no role, gives no access, and is ignored for anybody else. It is removed when the session ends and when the workspace is gone.

### Switching

A switch is a link to another address. `WorkspaceLayout` has the ID as its key, so all pages of the previous workspace are removed with their state, and their requests are cancelled. Name and role appear at once if the list is loaded. If that information is older than five seconds, a request checks it.

Remove the data of a workspace only together with its page, as `useWorkspaceExit` does. A page that is still there would ask for it again and again.

Every query about a workspace takes its key from `workspaceKeys.one(userId, workspaceId, …)`. An answer that arrives late can therefore only reach its own entry. Never build such a key by hand, and never leave out the user.

### Changes by others

There is no polling. The open workspace is loaded again when the tab becomes visible, when the connection returns and after **Try again**.

| Change                        | What happens                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| Another role                  | The new role and its permissions replace the old ones. All other data of the workspace is loaded again   |
| Removed, or workspace deleted | The page says that it is not available. Its data leaves the cache, the list and the storage              |
| The check fails               | The page stays, with a notice that it may be out of date. The session stays too                          |
| Session expired               | Signing in leads back to the same address                                                                |
| Another user signs in         | All private data is removed, and the frame is built again. Answers for the previous user are thrown away |

Until one of these moments, a page can show an old role. The API refuses what is no longer allowed.

## Creating a workspace

The form has one field. `lib/workspaces/workspace-rules.ts` checks the name like the DTO of the API: it must not be empty, has at most 60 characters after normalization, and contains no control characters. Keep both identical.

- **Verification.** Without a verified address, the form is replaced by the [request for another email](frontend-authentication.md#requesting-another-email). It returns by itself when the address is verified. If the API knows better than the page, the same happens after the attempt.
- **Once.** The request is never repeated automatically, and further clicks do nothing while it runs.
- **Unknown outcome.** After a lost connection, a timeout or an error of the server, the workspace may exist. The list is loaded once. If it has a new own workspace with this name, that one opens. Otherwise the form says what is known, and the user decides.
- **Limit.** After too many attempts, the button waits for the time in `Retry-After`.

## Appearance

The theme and the density apply to this browser and all of its tabs. `public/theme.js` sets both before the first paint. The density changes only the application, through the `--density-` variables. Components never ask which one is active. See the [design system](design-system.md#application).

## Adding a page to a workspace

1. Add the route as a child of `/w/:workspaceId` in `routes.tsx`, and the path to its entry in `destinations.ts`.
2. Use `useCurrentWorkspace` and `AppPage`, and build query keys with `workspaceKeys.one`.
3. Hide what `may` does not allow. Call `checkAccess` after a failed request, because the role can change at any time. It loads the workspace again.
4. Send changes with `useSingleMutation`, and `withKnownOutcome` where a lost answer can be checked. Show nothing before the API has confirmed it.

## Tests

- `src/app/workspaces.test.tsx` covers entry, creation, switching, late answers, access, accounts and the frame with a fake API.
- `tests/browser/tests/workspaces.test.ts` covers the same journeys with the real API, and `navigation.test.ts` the sidebar with the mouse, the keyboard and different windows. They run in [continuous integration](browser-tests.md#continuous-integration).

### Trying it by hand

1. Start everything as in the [authentication guide](frontend-authentication.md#trying-it-by-hand), and register an invented address. Sign in before opening the link from the email. The start page asks for the verification.
2. Verify the address in another tab and come back. The form appears. Create a workspace.
3. Create a second one with the switcher. Switch, reload, and use the back button. Open the other workspace in a second tab.
4. Register somebody else in a private window. Open the address of your workspace there. The page says that it is not available.
5. To see another role, [invite this person](members-and-invitations.md#trying-it-by-hand).

## Known limitations

- A change of the role or the membership is noticed when somebody returns to the tab, not at once.
- The email address of an account cannot be changed, because the [API has no endpoint](settings.md#missing-in-the-api).
