# @nodewatch/domain

Business rules used by the API and later by the worker. The web application reads them to [explain the roles](../../docs/settings.md#the-table-of-roles), and may use the definitions of assets for forms. What a user may do comes from the API.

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

`src/assets` contains the rules for [assets](../../docs/assets-architecture.md). The API calls them for assets. Those of locations, tags and relationships wait for their endpoints.

| File                     | Decides                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `asset-types.ts`         | Category, label, fields and usual address of each type     |
| `asset-specs.ts`         | Form of each specification, and how older ones are read    |
| `asset-addresses.ts`     | Stored form of addresses                                   |
| `texts.ts`, `limits.ts`  | Names, texts, keys for comparing names, and limits         |
| `inventory-number.ts`    | How a number is shown and recognized, and the external one |
| `asset-lifecycle.ts`     | Statuses, defaults, archiving                              |
| `asset-relationships.ts` | Kinds, combinations and direction of relationships         |
| `asset-access.ts`        | Which permission a field, filter, order or search needs    |
| `asset-history.ts`       | Events of a change, and what of them somebody may see      |

`src/workspace-permissions.ts` is the only place that defines what a role may do. The [role matrix](../../docs/workspaces.md#role-matrix) is the approved version of it, and the tests repeat it by hand. Change all three together.

**Planned:** confirming an outage after three failures, confirming recovery after two successes, and deciding whether an incident can be resolved.

- Do not depend on NestJS, React or Prisma. Accept plain data and return decisions.
- Cover every rule with unit tests.
- `npm run build:domain` compiles the package to `dist`, which Git ignores. `build:packages` includes it.
