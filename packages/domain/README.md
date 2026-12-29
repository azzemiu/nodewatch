# @nodewatch/domain

Business rules used by the API and later by the worker. The web application reads them only to [explain the roles](../../docs/settings.md#the-table-of-roles).

| Function                          | Decides                                                  |
| --------------------------------- | -------------------------------------------------------- |
| `hasPermission`                   | Whether a role in a workspace allows something           |
| `permissionsOf`                   | Everything that a role allows                            |
| `canManageRole`                   | Whether a role may manage members with another role      |
| `restorableUntil`, `isRestorable` | How long a deleted workspace can be restored             |
| `invitationStatus`                | The status of an invitation from its times               |
| `rolesNotOfferedBy`               | Which invitations end when a member changes role         |
| `needsFreshConfirmation`          | Whether an invitation needs a newer proof of the address |
| `isRecentConfirmation`            | Whether the proof of an address is recent enough         |

`src/workspace-permissions.ts` is the only place that defines what a role may do. The [role matrix](../../docs/workspaces.md#role-matrix) is the approved version of it, and the tests repeat it by hand. Change all three together.

**Planned:** confirming an outage after three failures, confirming recovery after two successes, and deciding whether an incident can be resolved.

- Do not depend on NestJS, React or Prisma. Accept plain data and return decisions.
- Cover every rule with unit tests.
- `npm run build:domain` compiles the package to `dist`, which Git ignores. `build:packages` includes it.
