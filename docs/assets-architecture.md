# Asset architecture

**Status:** the plan is approved. Phases 10.2 and 10.2.1 implemented the database, the rules and the contracts, and 10.3 the API for assets themselves. **There is no page and no monitoring for assets yet, and no endpoint for locations, tags, groups, relationships and changes of several assets.** Each section says what exists, and [what guarantees what](#what-guarantees-what) says which rules nothing enforces so far. The approved [decisions](#decisions) are at the end.

It covers the inventory of an IT team: what assets are, how they are stored, found, connected and archived, and how monitoring, incidents and tasks build on them later.

## Goals

- **Quick for simple things.** A website or a computer needs a name and a type. Everything else can wait.
- **Deep where needed.** Hardware, addresses, places, responsibilities and dependencies have a place of their own.
- **A foundation.** Monitoring, incidents and tasks refer to assets without changing them.

Nodewatch does not become an accounting system, a network planner or a configurable database. It has no depreciation, no checkout of devices, no management of address ranges, and no types that users define themselves.

## Starting point

Before Phase 10, the database had a core from the first migration. No endpoint and no page used it, except that removing a member or making them a Viewer emptied `Asset.ownerId`.

| Part                  | Before                                                                                                                                          | Phase 10                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `Asset`               | `workspaceId`, `id`, `name`, `kind`, `ownerId`                                                                                                  | Extended. Keeps its key, its foreign keys and its trigger     |
| `AssetKind`           | `SERVICE`, `SERVER`, `COMPUTER`, `NETWORK_DEVICE`                                                                                               | Replaced by 25 types in three categories                      |
| `Asset.ownerId`       | Refers to a membership of the same workspace. The trigger `asset_owner_can_work` refuses Viewers                                                | Unchanged                                                     |
| `Monitor`             | One for each asset, because its key is `(workspaceId, assetId)`. Stores the health                                                              | Unchanged. [Has to change](#monitoring) before monitoring     |
| `CheckResult`         | Belongs to the monitor, through the asset. Nothing writes it                                                                                    | Unchanged                                                     |
| `Incident`            | Belongs to the monitor, through the asset. One unresolved incident for each                                                                     | Unchanged                                                     |
| `Task`                | May refer to an asset. Tasks of an incident must                                                                                                | Unchanged. Its fields and indexes (TD-01, TD-02) come with it |
| `WorkspaceEvent`      | Append-only. Knows workspaces, members and invitations                                                                                          | New types of events and targets                               |
| Permissions           | `workspace:view` includes assets, `assets:manage` for Owners and Admins, `work:receive` for everybody except Viewers                            | One new permission, `assets:view-details`                     |
| Contracts, API, pages | None                                                                                                                                            | New                                                           |
| Prototype             | Watchroom has assets as a split view, a list and groups, a record with tabs, and a form. It assumes monitoring, one address and one flat "site" | Foundation of the design, without what nothing measures       |

The development database had no assets, tasks, monitors, incidents or results when this was written.

**Limitations that the plan had to solve.** Phase 10.2 solved 2 to 4 for assets. The first one stays until monitoring.

1. **One monitor for each asset** contradicts the approved requirement of several. `CheckResult` and `Incident` inherit the key. This is cheap to change while the tables are empty, and expensive after the first check.
2. **Missing fields and indexes** (TD-01, TD-02). Nothing says when an asset was created, and removing a member reads all assets of the workspace.
3. **Removing a member is silent for each asset.** The history of the member contains a number, but no asset could show why it lost its responsible person.
4. **`WorkspaceEvent` has no index for one target**, which the activity of an asset needs.

## What other products do

Read on 2026-12-29. "Page" means that the documentation page was read, "search" that only a summary of search results was available. No product was tried out, and nothing from this project was sent anywhere.

| Product                                                                                                                                                                                    | Source       | Seen                                                                                                                                                                    | For Nodewatch                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [Snipe-IT](https://snipe-it.readme.io/docs/managing-assets)                                                                                                                                | Page, search | Unique tags that count up. Archived assets have a view of their own. [Custom fields](https://snipe-it.readme.io/docs/custom-fields) belong to models                    | Take the number and the archive. Models, checkout and labels for states are too much              |
| [NetBox](https://netboxlabs.com/docs/netbox/customization/custom-fields/)                                                                                                                  | Page, search | Custom fields as JSON beside each object, checked by type. Nested locations. [Addresses](https://netboxlabs.com/docs/netbox/models/ipam/ipaddress) belong to interfaces | Take validated JSON and nested locations. Interfaces, racks and prefixes are for network planning |
| [GLPI](https://help.glpi-project.org/documentation/modules/configuration/general/impact_analysis)                                                                                          | Page, search | Impact analysis for chosen types. Locations as a tree                                                                                                                   | Take the tree. The graph comes later                                                              |
| [ServiceNow CMDB](https://www.servicenow.com/docs/r/yokohama/servicenow-platform/configuration-management-database-cmdb/c_CIRelationships.html)                                            | Search       | Pairs such as "Depends on / Used by". Hosting must not form a circle, and rules limit the combinations                                                                  | Take the pairs and different rules for circles. Leave out rules for each class                    |
| [Jira Assets](https://support.atlassian.com/jira-service-management-cloud/docs/recommended-data-structure-for-an-assets-schema/)                                                           | Search       | Schemas, types and attributes made by the customer                                                                                                                      | Too much. Somebody has to design a database before the first computer can be saved                |
| [Lansweeper](https://docs.lansweeper.com/docs/custom-fields)                                                                                                                               | Search       | Own types, states and kinds of relations                                                                                                                                | Later at most                                                                                     |
| [ManageEngine AssetExplorer](https://manageengine.com/products/asset-explorer/help/cmdb/cmdb-relationships.html)                                                                           | Search       | Types that inherit fields, a map of relations                                                                                                                           | A shared definition for each type gives the same without a hierarchy                              |
| [Zabbix](https://www.zabbix.com/documentation/current/en/manual/maintenance)                                                                                                               | Page, partly | Maintenance with and without collecting data                                                                                                                            | Keep measuring during maintenance, and do not alarm                                               |
| [Better Stack](https://betterstack.com/docs/uptime/pausing-monitors-and-maintenances.md)                                                                                                   | Page         | Pausing a check and announcing maintenance are different things                                                                                                         | Take the distinction                                                                              |
| [Datadog catalog](https://docs.datadoghq.com/internal_developer_portal/catalog/entity_model.md)                                                                                            | Page         | Owner, additional owners, tier and lifecycle are separate. Teams are recommended as owners                                                                              | Confirms the separation. Teams stay a later option                                                |
| [Linear](https://linear.app/docs/display-options)                                                                                                                                          | Search       | Filters remove rows, display options only arrange them                                                                                                                  | Take the distinction for grouping                                                                 |
| [PatternFly](https://www.patternfly.org/patterns/bulk-selection/)                                                                                                                          | Search       | Selecting a page and selecting everything are different actions, and the number is visible                                                                              | Take it for the selection                                                                         |
| [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [PostgreSQL 17](https://www.postgresql.org/docs/17/ddl-partitioning.html) | Page         | Safe requests to addresses from users. When partitions are worth it                                                                                                     | [Destinations](#destinations), [growth](#growth)                                                  |

Grafana, Sentry, Vercel, Plane, GitHub and Raycast were **not** studied in this phase. Vercel, Linear and Sentry influenced the [approved design](design-references.md) earlier.

**Common problems to avoid:** configuration before the first asset, forms with every field for every type, states that mix the use of a device with its health, and a deletion that takes the history with it.

## Classification

An asset has one **type**. The **category** follows from it and is not stored, so the two cannot contradict each other.

| Category                  | Types                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hardware                  | `SERVER` (physical server), `DESKTOP`, `LAPTOP`, `ROUTER`, `SWITCH`, `FIREWALL`, `ACCESS_POINT`, `PRINTER`, `CAMERA`, `STORAGE`, `UPS`, `OTHER_HARDWARE` |
| Virtual                   | `VIRTUAL_MACHINE`, `CONTAINER`, `KUBERNETES_CLUSTER`, `CLOUD_INSTANCE`, `OTHER_VIRTUAL`                                                                  |
| Applications and services | `WEBSITE`, `API`, `DATABASE`, `APPLICATION`, `DNS`, `MAIL`, `WORKER`, `OTHER_SERVICE`                                                                    |

| Way                       | For                                                                   | Against                                                                             |
| ------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Enum in the database only | The database refuses unknown values. Like all other states here       | Says nothing about fields and categories                                            |
| Reference table           | Types without a migration                                             | Rows that the code has to know anyway, and one more join. Useful only for own types |
| Definitions in code only  | One place                                                             | The database accepts anything                                                       |
| **Enum and definitions**  | The database refuses unknown values, `packages/domain` describes them | A new type needs a migration and a definition. A test compares both                 |

**Own types later:** a table `CustomAssetType` with a name and a base type, and an empty column `Asset.customTypeId`. The base type keeps deciding the category, fields and rules, so nothing that exists has to move.

An asset can be registered with a general type, such as "Other hardware", and get a better one later.

**Implemented** as the enum `AssetType` and `ASSET_TYPES` in `packages/domain/src/assets/asset-types.ts`. A definition without a type, or the other way around, is a compile error, and a test compares both with the database. A new type needs `ALTER TYPE … ADD VALUE` in a migration of its own, the contract and a definition.

## Data model

**Implemented** by the migrations `20261229090000_asset_foundation` and `20261229150000_external_inventory_number`. The diagram shows the actual schema.

```mermaid
erDiagram
    Workspace ||--o{ Asset : owns
    Workspace ||--o| WorkspaceCounter : numbers
    Workspace ||--o{ Location : has
    Workspace ||--o{ Tag : has
    Workspace ||--o{ WorkspaceEvent : records
    Membership |o--o{ Asset : "is responsible for"
    User |o--o{ Asset : created
    User ||--o{ AssetRelationship : created
    Location |o--o{ Asset : holds
    Location |o--o{ Location : contains
    Asset ||--o{ AssetAddress : "is reached at"
    Asset ||--o{ AssetTag : carries
    Tag ||--o{ AssetTag : marks
    Asset ||--o{ AssetRelationship : "is the source of"
    Asset ||--o{ AssetRelationship : "is the target of"
    Asset ||--o| Monitor : has
    Asset |o--o{ Task : concerns

    Asset {
        uuid workspaceId PK, FK
        uuid id PK
        int inventoryNumber UK "unique in the workspace"
        text externalInventoryNumber "optional"
        text externalInventoryKey UK "unique in the workspace"
        text name
        text description "optional"
        AssetType type
        AssetStatus status "ACTIVE"
        AssetCriticality criticality "MEDIUM"
        AssetEnvironment environment "optional"
        uuid ownerId FK "optional, membership"
        uuid locationId FK "optional"
        text manufacturer "optional"
        text model "optional"
        text serialNumber "optional"
        jsonb specs "empty object"
        int specsVersion "1"
        int version "1"
        uuid createdById FK "empty for older rows"
        timestamptz createdAt
        timestamptz updatedAt
        timestamptz statusChangedAt
        timestamptz archivedAt "optional"
    }
    AssetAddress {
        uuid workspaceId PK, FK
        uuid id PK
        uuid assetId FK
        AddressKind kind
        text value
        int port "optional, not for URL and MAC"
        text label "optional"
        int position "0 to 19"
    }
    Location {
        uuid workspaceId PK, FK
        uuid id PK
        uuid parentId FK "optional"
        text name
        text nameKey UK "unique below its parent"
        timestamptz createdAt
        timestamptz updatedAt
    }
    Tag {
        uuid workspaceId PK, FK
        uuid id PK
        text name
        text nameKey UK "unique in the workspace"
        timestamptz createdAt
        timestamptz updatedAt
    }
    AssetTag {
        uuid workspaceId PK, FK
        uuid assetId PK, FK
        uuid tagId PK, FK
    }
    AssetRelationship {
        uuid workspaceId PK, FK
        uuid id PK
        RelationshipType type
        uuid sourceId FK
        uuid targetId FK
        uuid createdById FK
        timestamptz createdAt
    }
    WorkspaceCounter {
        uuid workspaceId PK, FK
        int lastInventoryNumber
    }
```

Six new tables: `AssetAddress`, `Location`, `Tag`, `AssetTag`, `AssetRelationship` and `WorkspaceCounter`. Types, specifications, status and activity need none. `Monitor`, `CheckResult`, `Incident` and `Task` did not change.

### Fields of an asset

| Field                                             | Kind              | Rule                                                                                                                |
| ------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| `workspaceId`, `id`                               | Key               | The client may choose the ID, see [repeated requests](#repeated-and-conflicting-requests)                           |
| `inventoryNumber`                                 | Generated         | See [inventory numbers](#inventory-numbers)                                                                         |
| `externalInventoryNumber`                         | Optional          | See [external inventory numbers](#external-inventory-numbers)                                                       |
| `name`                                            | **Required**      | 1 to 120 characters, checked like the name of a workspace. Not unique, because two printers may be called "Printer" |
| `type`                                            | **Required**      | See above                                                                                                           |
| `status`                                          | Default `ACTIVE`  | [Status](#status-health-and-criticality)                                                                            |
| `criticality`                                     | Default `MEDIUM`  | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`                                                                                 |
| `environment`                                     | Optional          | `PRODUCTION`, `STAGING`, `DEVELOPMENT`, `TESTING`, `OTHER`. Empty means that nobody said                            |
| `ownerId`                                         | Optional          | The responsible member. The interface says "Responsible", because "Owner" is a role of the workspace                |
| `locationId`, tags                                | Optional          | [Locations and tags](#locations-tags-and-environments)                                                              |
| `description`                                     | Optional          | Plain text, up to 2,000 characters                                                                                  |
| `manufacturer`, `model`, `serialNumber`           | Optional, by type | Columns, because people search for them. Up to 100 characters                                                       |
| `specs`, `specsVersion`                           | Optional, by type | [Validated JSON](#specifications) and the version of its fields                                                     |
| `version`                                         | Generated         | Every change adds 1, to notice [conflicts](#repeated-and-conflicting-requests)                                      |
| `createdById`, `createdAt`, `updatedAt`           | Generated         | `createdById` refers to the account, so that it survives the membership. Empty for rows from before                 |
| `statusChangedAt`, `archivedAt`                   | Generated         | "In maintenance for 9 days"                                                                                         |
| Category, health, number of tasks                 | Derived           | Never stored on the asset                                                                                           |
| Purchase date, cost, currency, supplier, warranty | **Postponed**     | A table `AssetProcurement` with a permission of its own, because money is not for everybody                         |
| Installation and last maintenance                 | **Postponed**     | The last maintenance follows from finished tasks once they exist. A field would soon be wrong                       |

### Inventory numbers

Every asset has a number, shown as `A-142`. It is the inventory number, made by Nodewatch, and not a text that somebody enters. Only the number is stored, so the prefix is a matter of display.

- **Unique in its workspace and independent of the ID.** Two workspaces both have an `A-1`.
- **It never changes and is never given again**, whatever happens to the name, the type or the archive. Triggers refuse another number, a number above the counter, and a counter that goes back or disappears. Assets are not deleted, and even if a row disappeared, the counter would not return.
- **`reserveInventoryNumbers(tx, workspaceId, count)`** in `packages/db` is the only way to get one. It increases the counter and keeps its row locked until the transaction ends. Parallel creations in one workspace wait for each other, those in other workspaces do not. An import can reserve a block.
- **No gaps from failed attempts.** The number belongs to the transaction and returns with a rollback. Gaps would do no harm, so nobody should rely on their absence.
- **Existing assets** got numbers in the order of name and ID.

#### Rollback, archive and restoration

| What happens                | Generated number                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| The creation fails          | The counter returns to its old value with the transaction. The next asset gets the number |
| Archived, restored          | Stays with the asset. Nobody else gets it                                                 |
| A block is only partly used | The rest is lost, if the transaction is saved. Reserve exactly as many as are created     |

### External inventory numbers

Many organizations have an inventory already, with stickers and lists. `externalInventoryNumber`, shown as **"External inventory number"**, keeps their number. It replaces neither the ID nor the generated number, and nothing in Nodewatch refers to it. It is optional and offered for every type.

- **A text of up to 100 characters, kept as it was entered.** `000123` keeps its zeros. Letters of all languages, spaces inside and separators such as `-`, `/`, `.`, `_`, `:` and `#` are allowed. Spaces around it are removed, and an empty text means none.
- **Refused:** control characters, invisible characters such as marks for the direction of text, and addresses with a password. Two numbers with an invisible difference would look the same.
- **Unique in the workspace, without regard to case.** Archived assets keep theirs, so that restoring never fails. Any number of assets can have none.

`externalInventoryKey` decides whether two are the same. `checkExternalInventoryNumber` returns the number and its key, and both are stored together.

| Same                                     | Different                                     |
| ---------------------------------------- | --------------------------------------------- |
| `INV-001`, `inv-001`                     | `1`, `01`, `001`                              |
| `INV-001` with a hyphen, a dash or minus | `INV-001`, `INV001`, `INV 001`, `INV/001`     |
| `INV 001` with one or several spaces     | `O` and `0`, or a Latin and a Cyrillic letter |
| Full-width and ordinary characters       |                                               |

**Why without case:** people type `inv-001` from a sticker that says `INV-001`, and scanners differ. Two devices whose numbers differ only in case are far less likely than one device that is registered twice. If an organization really has such numbers, the second one is refused with a clear message and has to be written differently. Making the rule stricter later would need a cleanup of existing rows.

**Why a column for the key:** an index on `lower(…)` would be enough for case, but Prisma does not notice when it is missing. The column has an ordinary unique index, which ignores empty values. It follows `nameKey` of locations and tags. The database checks the form of the key and that number and key come together. **It cannot check that the key belongs to the number.** Writing both from one result of the function is the duty of the API.

**In the API:**

- `isUniqueViolation(error, 'Asset_workspaceId_externalInventoryKey_key')` becomes `409 EXTERNAL_INVENTORY_NUMBER_TAKEN`. Never look for the number first and trust the result, because somebody else can be faster.
- Two assets cannot exchange their numbers in one step. One has to give up its number first, also within one transaction.
- The search compares `externalInventoryKey(text)` with the column. A search for `142` finds `A-142` and external numbers with 142.

**For an import later:** read the cells as text, because spreadsheets remove zeros. Compare the keys with each other first, and then with the database. Numbers can begin with `=`, `+`, `-` or `@`, which an export has to make harmless.

### Addresses

An asset can have up to 20 addresses in `AssetAddress`. A server has several IP addresses, and a website may answer at several names, so columns on the asset would be too few at once.

| Kind       | Stored form                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| `HOSTNAME` | Lowercase, without a dot at the end, international names as they are written in DNS                        |
| `IP`       | The canonical form of PostgreSQL for IPv4 and IPv6. No networks and no zones such as `%eth0`               |
| `MAC`      | `08:00:2b:01:02:03`. Other ways to write it are converted                                                  |
| `URL`      | `http` or `https` only, at most 2,000 characters. **An address with a user name or a password is refused** |

- `position` keeps the order. The first one is shown in lists. `label` is a short note, such as "Management".
- **Two assets may have the same address**, because private ranges repeat between locations. The form can point it out. One asset has an address once for each port.
- **Port:** an optional column for host names and IP addresses, 1 to 65535. In a URL it is part of the text. **Protocol:** not a field. How to check something belongs to a monitor.
- **Interfaces** with names, speeds and cables are not planned. `label` covers what small teams need.
- An address never starts a request. See [destinations](#destinations).

`checkAddress` in `packages/domain` converts what people type to the stored form, and `asset_address_valid` accepts nothing else. A test compares both with thousands of random addresses, because a difference would refuse a correct address with an internal error.

**A new kind of address needs more than a new value of `AddressKind`.** `asset_address_valid` lists the four kinds and has no rule for others, and PostgreSQL accepts a row when a check has no result. A fifth kind would therefore be stored without any validation. Its migration has to replace the constraint with one that covers the new kind and ends with `ELSE false`. The same change needs the rule in `checkAddress`, the definition and a probe in `packages/db/scripts/constraints.mjs`, and a comparison of both rules in `asset-foundation.test.ts`.

### Specifications

| Way                                                 | For                                                  | Against                                                                                  |
| --------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Column for everything                               | Types and constraints of the database                | More than 40 columns, most of them empty, and a migration for each new field             |
| Table for each type                                 | Clean                                                | 25 tables, and changing the type moves rows                                              |
| Rows with name and value                            | Flexible                                             | No types, many rows, slow to read and filter                                             |
| **Columns for what is searched, JSON for the rest** | Few columns, and a new field needs only a definition | The database checks only that it is an object of up to 8 KB. The API must check the rest |

`specs` accepts only the fields that the type allows. `checkSpecs` refuses unknown fields, wrong types, long texts and numbers that make no sense, and leaves out empty ones.

| Field                              | Form                                 | Offered for                                                        |
| ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------ |
| `cpu`                              | Text, 200                            | Servers, computers, virtual machines, cloud instances, other kinds |
| `cpuCores`                         | Whole number, 1 to 4,096             | The same, and containers                                           |
| `architecture`                     | `X86`, `X86_64`, `ARM64`, `OTHER`    | As `cpu`                                                           |
| `memoryGb`                         | Up to 65,536, three decimals         | As `cpuCores`                                                      |
| `storageGb`                        | Up to 100,000,000, three decimals    | As `cpu`, and storage and databases                                |
| `operatingSystem`, `osVersion`     | Text, 100                            | As `cpu`, and storage                                              |
| `firmwareVersion`                  | Text, 100                            | Network devices, printers, cameras, storage, UPS                   |
| `portCount`                        | Whole number, 1 to 4,096             | Routers, switches, firewalls                                       |
| `printTechnology`, `printsInColor` | `LASER`, `INKJET`, … and yes or no   | Printers                                                           |
| `capacityVa`                       | Whole number                         | UPS                                                                |
| `image`                            | Text, 300                            | Containers                                                         |
| `nodeCount`                        | Whole number, 1 to 100,000           | Kubernetes clusters                                                |
| `apiStyle`                         | `REST`, `GRAPHQL`, `GRPC`, `SOAP`, … | APIs                                                               |
| `software`, `softwareVersion`      | Text, 100                            | Services and containers, for example "PostgreSQL" and "17"         |
| `provider`, `region`               | Text, 100                            | Cloud instances, virtual machines, clusters, services              |

`ASSET_TYPES` is the exact list for each type.

**Changing the fields later.** Rows must stay readable when the definitions change, so writing is strict and reading is not.

| Change                                 | What to do                                                                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| New field, wider limit, another option | Only the definition. Older rows do not have it, which is allowed for every field                                                                     |
| Narrower limit, removed field          | Only the definition. `readSpecs` leaves out what does not fit and names it in `ignored`, so that a page can say so. The next save needs valid fields |
| Renamed field, other unit              | Increase `SPECS_VERSION` and add a step to `SPEC_UPGRADES`. `readSpecs` applies the steps since the `specsVersion` of the row                        |
| Field that is searched or filtered     | A column, with a migration that moves the values                                                                                                     |

Rows are converted when they are read, and stored in the new form with the next change. A migration can convert all of them later, but no release has to wait for it.

**No secrets.** There is no field for passwords or keys, URLs with credentials are refused, also inside of texts, and the form has to say who can read the description. The API cannot recognize every secret in free text.

### What guarantees what

**The database** refuses these for every program, also for a mistake in the API. Each has a test that breaks it, and `npm run db:verify` checks them on a real database.

| Rule                                                                                 | How                                                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| No reference across workspaces                                                       | Composite foreign keys with `workspaceId`, all `RESTRICT`                                               |
| No Viewer and nobody from outside is responsible                                     | Foreign key to the membership, trigger `asset_owner_can_work`                                           |
| Inventory numbers are unique, stable and not above the counter                       | Unique index, triggers `asset_number_stable`, `workspace_counter_only_grows`, `workspace_counter_stays` |
| An external number exists once in a workspace, has its form and never lacks its key  | Unique index on the key, `asset_external_number_valid`                                                  |
| Every change of an asset adds exactly 1 to `version`                                 | Trigger `asset_version_counts`                                                                          |
| Texts are trimmed, not empty, not too long. `specs` is an object of up to 8 KB       | `asset_name_valid`, `asset_texts_valid`, `asset_specs_valid`, `asset_counts_valid`                      |
| Addresses are in their stored form, without credentials. Ports, labels, 20 at most   | `asset_address_valid`, `asset_address_details_valid`                                                    |
| One asset has an address and port once                                               | Unique index, and `one_address_without_port` for those without a port                                   |
| A location exists once below its parent, and a tag once in a workspace               | Unique indexes on `nameKey`, and `one_root_location_name` for places without a parent                   |
| Locations have no circle and 6 levels at most                                        | Trigger `location_tree_valid`, with a lock for the workspace                                            |
| A relationship exists once, never with itself. "Connected to" has only one direction | Unique index, `asset_relationship_valid`                                                                |
| "Runs on" and "Part of" have no circle, each for itself                              | Trigger `asset_relationship_no_cycle`, with the same lock                                               |
| Events cannot be changed or deleted                                                  | Trigger `workspace_event_append_only`                                                                   |

**The API** enforces these with the functions in `packages/domain`. The database accepts rows that break them, so every other program that writes assets has to call them as well.

| Rule                                                                               | Function                                               | Called                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------- |
| Fields and values fit the type                                                     | `checkSpecs`, `unsupportedFields`                      | `applyInput`                        |
| Texts and addresses are normalized, and URLs have no credentials                   | `checkName`, `checkText`, `checkAddresses`             | `applyInput`                        |
| The key belongs to the external number                                             | `checkExternalInventoryNumber`                         | `applyInput`                        |
| People do not change an [archived asset](#read-only-for-people-not-for-the-system) | `isEditable`                                           | `AssetsService`                     |
| `WORKSPACE_MAX_ASSETS`                                                             |                                                        | `AssetsService`                     |
| 20 tags for each asset                                                             | `ASSET_LIMITS`                                         | DTO                                 |
| Who sees which field, filter, order, search result and event                       | `asset-access.ts`, `asset-history.ts`, `asset-rows.ts` | Queries of the list, asset, history |
| `nameKey` belongs to the name, limits of locations and tags                        | `nameKey`                                              | **Nothing yet**, 10.5               |
| Combinations of relationships, 200 for each asset, and types that still fit them   | `canRelate`, `relationshipEnds`                        | **Nothing yet**, 10.7               |

`RESTRICT` stays everywhere. `ON DELETE SET NULL` with a list of columns would keep `workspaceId`, but Prisma cannot describe it, and an explicit change can be counted and recorded.

### Limits

`AppConfig.assets` contains `WORKSPACE_MAX_ASSETS` (10,000), `WORKSPACE_MAX_LOCATIONS` (1,000) and `WORKSPACE_MAX_TAGS` (200). Archived assets count, because they still take space.

- **Assets**, implemented: call `reserveInventoryNumbers` first and check the limit afterwards. The locked counter makes sure that nobody else adds one in between. There are never more assets than numbers, so **count only when the number is above the limit**. Counting always is correct too, but keeps the others waiting longer.
- **Locations and tags**, from 10.5: call `lockWorkspaceStructure` first and count afterwards.
- **Changing a limit** needs a new value in the environment of the API and a restart. It holds for all workspaces, which is the approved behavior. There are no plans, subscriptions or quotas for single workspaces. A lower limit removes nothing and only stops new ones.

### Indexes

| Index                                                                                               | Serves                                                    |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `Asset (workspaceId, name, id)`                                                                     | The list, every page after the first, and the archive     |
| `Asset (workspaceId, updatedAt, id)`                                                                | "Recently changed"                                        |
| `Asset (workspaceId, ownerId)`                                                                      | Removing a member (TD-01), "Mine", foreign key            |
| `Asset (workspaceId, locationId)`                                                                   | Filter by location, foreign key                           |
| Unique `Asset (workspaceId, inventoryNumber)`                                                       | Sort by number, search for `A-142`                        |
| Unique `Asset (workspaceId, externalInventoryKey)`                                                  | No external number twice, search for a complete one       |
| Unique `AssetAddress (workspaceId, assetId, position)`                                              | Details in their order, foreign key                       |
| Unique `AssetAddress (workspaceId, assetId, value, port)`                                           | No address twice. The search reads only this index        |
| Unique `Location (workspaceId, parentId, nameKey)`, unique `Tag (workspaceId, nameKey)`             | Names, and the places below one                           |
| `AssetTag (workspaceId, tagId, assetId)`                                                            | Filter by tag. The primary key serves the other direction |
| Unique `AssetRelationship (workspaceId, sourceId, type, targetId)`, `(workspaceId, targetId, type)` | Both directions of the graph, and the check for circles   |
| `WorkspaceEvent (workspaceId, targetType, targetId, createdAt, id)`                                 | Activity of an asset                                      |

**No index** for type, status, criticality, environment, `archivedAt` and `createdById`. The first ones have few values, and the rows of one workspace are read in a few milliseconds, see [measurements](#measurements). `createdById` matters only when accounts can be deleted. More indexes would only slow down changes.

## Forms

One definition in `packages/domain` describes the fields of all types. **The definitions exist**, the forms do not. The API will validate with it, and the form will be built from it, so they cannot drift apart.

```ts
interface AssetTypeDefinition {
  label: string;
  category: AssetCategory;
  /** What the first address of this type usually is. */
  address: AddressKind;
  /** Shown at once, in this order. */
  main: readonly TechnicalField[];
  /** Behind "More details". Everything else is not offered for this type. */
  more: readonly TechnicalField[];
}
```

`SPEC_FIELDS` adds the label, the kind of input, the limits, the options and the unit of each field.

- `packages/domain` contains fields, limits and types. Texts and controls belong to the web application, requests and errors to the API. There is no general engine for forms with conditions and layouts.
- The web application may use the package to describe fields and to check input early. What a user may do still comes from the API.

| Type         | Shown at once                                                                    | More details                                                   |
| ------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Website, API | Name, URL, environment, criticality, responsible, software                       | Provider, region, description, tags                            |
| Server       | Name, hostname, IP address, operating system, location, criticality, responsible | Serial number, CPU, cores, architecture, memory, storage, tags |
| Printer      | Name, IP address, manufacturer, model, location, responsible                     | Serial number, firmware, print technology, description, tags   |

**Behavior**

- **Only the name and the type are required**, also for a website without a URL. The details then say "No address yet". A required field would be filled with something invented.
- **Defaults:** active, medium criticality, nobody responsible. The environment stays empty.
- **Checking:** each field after leaving it, all of them before sending, and always in the API, with messages for each field.
- **Unsaved changes** use the existing `UnsavedChanges`.
- **Text** is normalized to Unicode NFC and may be in any language. Control characters are refused.

**Changing the type.** Common fields and addresses always stay. If the new type does not know a field that has a value, the form lists it: "Serial number and memory are not used for a website and will be removed." The API refuses the change with `409 FIELDS_NOT_SUPPORTED` and the names of the fields, unless the request empties them. Nothing disappears silently, and nothing invisible stays stored.

## Status, health and criticality

| Concept         | Question                         | Decided by        | Values                                                                                     |
| --------------- | -------------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| **Status**      | Is it in use?                    | A person          | `ACTIVE`, `MAINTENANCE`, `INACTIVE`, `RETIRED`                                             |
| **Archived**    | Does it belong to the inventory? | A person          | `archivedAt`, empty or a time                                                              |
| **Health**      | Does it work?                    | Measurements only | Healthy, Degraded, Down, Unknown, and "Not monitored" or "Paused" when nothing is measured |
| **Criticality** | How bad is it when it fails?     | A person          | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`                                                        |

**Archived is not a status.** As a fifth value, it would replace the others: nobody could say whether an archived laptop was retired or only filed by mistake, and restoring it would have to guess.

**Health** keeps the existing value `DEGRADED` for what the requirements call "Warning". "Not monitored" is the absence of a monitor and is never stored. Until monitoring exists, the API sends no health and the page shows none.

| Status        | Means                                  | Future monitoring                                | Future incidents and tasks                                 |
| ------------- | -------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| `ACTIVE`      | In use                                 | Checks run                                       | Failures open incidents                                    |
| `MAINTENANCE` | In use, somebody works on it           | Checks run and are stored, marked as maintenance | No new incident and no alarm. An open incident stays open  |
| `INACTIVE`    | Not in use now, for example in storage | No checks. The health is "Paused"                | No new incident. Tasks are possible                        |
| `RETIRED`     | Will not be used again                 | No checks                                        | No new incident. Tasks are possible, such as wiping a disk |

- **Every status can follow every other one.** People correct mistakes, and a retired server sometimes returns. The only forbidden change is one of an archived asset.
- After choosing `RETIRED`, the page offers to archive. It does not happen by itself.
- **Risk:** a forgotten maintenance hides outages. The page always shows since when it lasts. The monitoring phase adds an end time or planned windows in a table of their own, which never change this status.
- Leaving maintenance starts the counters of failed checks again.

## Locations, tags and environments

**Locations** form a tree: `Almaty → Main office → Floor 2 → Server room`. Each has a name and maybe a parent.

- **No fixed levels.** Kinds such as "building" or "rack" would force small teams to fill in levels that they do not have.
- At most 6 levels, and 1,000 locations in a workspace. A flat list is a tree with one level.
- **Filtering** by a location includes everything below it, with a recursive query. An option limits it to the location itself.
- **Renaming** changes only the location. Assets refer to its ID, so it creates no event for them.
- **Moving** it moves everything below. The database refuses circles and a seventh level, also when two people move at once.
- **Deleting** is planned for 10.5: refused while it has locations below. Its assets, also archived ones, move to the parent or to no location, each with an event and a new `version`. The dialog names their number first, and the answer returns it. The database only refuses to delete a location that is in use.

- Cloud and virtual assets need no location. Their region is a specification. A virtual machine is where its host is, and the page can show that from the relationship without storing it.

**Tags** are short names of 1 to 40 characters without regard to case, up to 20 for an asset and 200 for a workspace. They are created while typing or on the page that manages them, by Owners and Admins. Renaming one to an existing name is refused by the database. Renaming creates no events, because assets refer to the ID. Deleting one is planned for 10.5: it removes the tag from all assets after naming their number. The database refuses to delete a tag that is in use. **No colors:** in this design, a color means a state.

**Environments** are a fixed list, because monitoring rules may depend on it later. Special cases can use tags.

## Responsibility

One member is responsible, or nobody. Owners, Admins and Members can be.

| Event                                | Effect                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Removed, leaves, or becomes a Viewer | **Implemented:** the asset has nobody responsible, `version` increases, and each asset gets an event with the reason, also an archived one |
| Ownership is transferred             | Nothing. Both people keep their assets                                                                                                     |
| Workspace is deleted                 | Nothing. Nobody can see it                                                                                                                 |
| Workspace is restored                | Everybody is responsible as before                                                                                                         |
| Asset is archived                    | The person stays, as part of the record. Archived assets do not count as "Mine" or as unassigned work                                      |

`assetsWithoutOwner` in the answers about members counts only assets that are not archived.

**Locks.** The trigger locks the membership of a new responsible person. Lock the membership first and the asset after it, as a removal does, otherwise the two can block each other. `DatabaseService.transaction` would repeat it, but avoiding it is better.

Later, if needed: a table for further people with a function, such as watchers or an escalation contact, and teams as a second possible reference beside `ownerId`. Neither changes what exists now.

## Relationships

**The table, the rules and the contracts exist.** The endpoints and pages follow in 10.7.

Five proposed kinds become four, because nobody could reliably choose between "Hosted on" and "Runs on".

| Type           | Reads as     | From the other side | Circles                                       | Combinations                                              |
| -------------- | ------------ | ------------------- | --------------------------------------------- | --------------------------------------------------------- |
| `DEPENDS_ON`   | Depends on   | Needed by           | **Allowed.** Two services can need each other | All                                                       |
| `RUNS_ON`      | Runs on      | Hosts               | Refused                                       | Virtual assets and services on hardware or virtual assets |
| `PART_OF`      | Part of      | Contains            | Refused                                       | All. For example, a switch in a stack                     |
| `CONNECTED_TO` | Connected to | Connected to        | Not applicable, no direction                  | Hardware and virtual assets                               |

- **One row for each relationship.** The other label comes from the direction. For `CONNECTED_TO`, the smaller ID is always the source, so A–B and B–A are the same row.
- An asset can run on several others, such as an application on two servers. A single host would be wrong for clusters.
- `RUNS_ON` does not also need `DEPENDS_ON`. What runs on something depends on it, and the map can treat it like that.
- **Changing the type** of an asset is refused with `409 RELATIONSHIP_NOT_SUPPORTED` if a relationship would become impossible.
- **Archived** assets keep their relationships, which are marked. New ones to them are refused.
- At most 200 for one asset.

**Circles.** Two people can add A → B and B → A at the same moment, and each check alone finds nothing. Adding a `RUNS_ON` or `PART_OF` relationship, or moving a location, therefore takes one advisory lock for the structure of the workspace, and then walks up from the target. **Triggers do both**, so no program can forget it. Each kind is checked for itself: A runs on B and B is part of A is possible. The lock of the workspace itself is not used, because it would make these changes wait for changes of members.

**For the map later.** The API returns the direct neighbors of one asset. The map needs a separate endpoint with a limited depth and number of assets, a list of visited ones because circles exist, and the current health of each. **Nothing is concluded from the graph now:** an asset is not "down" because its server is. A later rule may group incidents, and has to be decided first.

## Monitoring

**Nothing of this section is built in Phase 10.** It fixes what the registry must not prevent.

- An asset can have no monitor or several. A monitor has its own destination, copied from an address if the user wants, and changing one never changes the other.
- Results belong to a monitor. They are history. The current health belongs to the monitor, and the health of the asset is computed from its monitors.

```mermaid
flowchart LR
    Workspace --> Asset
    Asset -->|has several| Monitor
    Monitor -->|writes| CheckResult
    Monitor -->|current health| Asset
    Monitor -->|repeated failures| Incident
    Incident -->|belongs to| Asset
    Incident -->|primary task| Task
    Task -->|may concern| Asset
    Member -->|responsible for| Asset
    Member -->|assigned to| Task
```

**The key of `Monitor` must change first.** It needs its own `id`. `CheckResult` then refers to `monitorId`, and `Incident` directly to the asset. This belongs to the monitoring phase, together with TD-03 and TD-04, and is registered as [TD-25](technical-debt.md). It is **not** part of Phase 10, because nobody can design the scheduling fields well before that phase, and the tables stay empty until then.

| Situation                           | Rule proposed for the monitoring phase                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Monitors disagree                   | The asset shows the worst current health and says which monitor it comes from                |
| Paused monitor                      | Does not count. If all are paused, the asset is "Paused"                                     |
| No result for two intervals         | "Unknown", as [decided](architecture.md#failure-handling). Never "Healthy" and never "Down"  |
| Several monitors of one asset fail  | **Undecided.** How failures are grouped into incidents is decided when incidents are planned |
| Asset inactive, retired or archived | No checks are claimed. A late result is stored or discarded, but opens nothing               |

### Destinations

Registering or changing an asset never causes a request: no name is resolved, no preview or icon loaded, and nothing is pinged. A test makes sure that the API opens no connection.

The worker (TD-05) will open addresses that users enter. Requirements:

1. Resolve the name once, check **all** results, and connect to the checked address, so that a second answer of the DNS cannot redirect it. Keep the name for the certificate.
2. Refuse loopback, private, link-local, multicast and reserved ranges for IPv4 and IPv6, also IPv4 inside IPv6, and the metadata services of clouds.
3. Follow no redirects. Limit the time, the size and the ports, and store no bodies.
4. Run in a process without secrets that it does not need, and in a network that cannot reach the database of others or internal services. The code alone is not enough.

**Consequence:** a hosted Nodewatch cannot check a printer at `10.0.0.12`. Private networks need an agent inside them, or an installation of its own with explicitly allowed ranges. The product must say so when monitoring is introduced, because inventories of offices consist mostly of such devices.

## Incidents and tasks

- An asset has many incidents and tasks over time. Both keep their reference when it is archived.
- **Default for new work:** the task of an incident goes to the responsible person if they can still work, and otherwise to nobody, and the admins are told. This was [decided](architecture.md#first-outage) before. For planned tasks, the form suggests the person and does not insist.
- Changing the responsible person **never** moves existing tasks. The page may offer it.
- Recovery and completion stay separate: monitoring confirms that something works, a person finishes the task and resolves the incident.
- **Tasks may exist without an asset**, as today. "Prepare the audit" belongs to nothing, and a rule would lead to invented assets.
- `completedById` and the finished tasks of people who left stay as they are.
- `kind` of a task has no value for maintenance. A planned task with an asset is enough until there is a repetition.

## Archiving and history

| Question                 | Answer                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Who, and what is needed? | `assets:manage`. No password, because it can be undone                                                               |
| What happens?            | `archivedAt` is set. Status, person, location, tags, addresses and relationships stay                                |
| Where is it?             | Not in lists, groups, choices and numbers. The filter **Archived** shows archived assets, and links to it still work |
| Can it be changed?       | No, except by restoring it. `409 ASSET_ARCHIVED`                                                                     |
| Restoring                | Everything is as before, for as long as the workspace exists. A person who left meanwhile is no longer responsible   |
| Open work, later         | Refused while an incident is unresolved. Planned tasks stay, and the dialog names their number                       |
| Permanent deletion       | Not offered. It belongs to the open question of [retention](database.md#retention)                                   |

### Read-only for people, not for the system

"Archived assets do not change" is a rule for requests of people about the asset: editing, assigning, tagging and relating are refused until somebody restores it. It is not a promise about the row.

**The system still takes an archived asset from a person who leaves the workspace or becomes a Viewer.** This is implemented since 10.2. The membership could not end otherwise, because the foreign key and the trigger protect it, and restoring the asset later would make somebody responsible who must not be. Such a change

- empties only the responsible person, and never restores the asset or touches its other fields,
- adds 1 to `version` like every change, so that an open form notices it,
- writes `ASSET_RESPONSIBLE_CHANGED` with the reason and the person who caused it,
- is not counted in `assetsWithoutOwner`, because nobody has to find a new person for an archived asset.

For this reason, no trigger makes archived rows read-only. Deleting a tag or a location (10.5) will be a further change of this kind. The API has to check `isEditable` after it has locked the row, or use `WHERE "archivedAt" IS NULL` together with `version`.

An asset that was created by mistake can only be archived. That is acceptable, because the archive is out of sight.

**Events** use `WorkspaceEvent` with the target `ASSET`, in the transaction of the change. The types and `assetChangeEvents`, which compares two states and returns the events, exist. The API writes all of them up to `ASSET_RESTORED`, and also when a member is removed or becomes a Viewer. Those of relationships follow in 10.7.

| Type                                                | Metadata                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `ASSET_CREATED`                                     | Type, and ID of the responsible person                                                                             |
| `ASSET_UPDATED`                                     | **Names** of the changed fields, never their values                                                                |
| `ASSET_RESPONSIBLE_CHANGED`                         | IDs of the previous and the new person, and the reason: requested, left, removed or became a Viewer                |
| `ASSET_STATUS_CHANGED`, `ASSET_CRITICALITY_CHANGED` | Previous and new value                                                                                             |
| `ASSET_LOCATION_CHANGED`                            | IDs of the previous and the new location                                                                           |
| `ASSET_ARCHIVED`, `ASSET_RESTORED`                  | None                                                                                                               |
| `RELATIONSHIP_ADDED`, `RELATIONSHIP_REMOVED`        | Type, direction and ID of the other asset. One event for each of the two assets                                    |
| `LOCATION_DELETED`, `TAG_DELETED`                   | **Planned for 10.5**, with targets of their own. Name, because nothing else remembers it, and the number of assets |

- **No addresses, serial numbers, descriptions or names of people.** Rows can never be deleted, so a mistyped password in a field would stay forever.
- One request creates one event of each kind at most for each asset. A request without a change creates none.
- **People who left** appear as "Former member". Members cannot see the names of others who are gone anywhere else today.
- Everybody who sees the asset sees its activity. For Viewers, the changes of the location and of relationships are left out by the query, and `visibleFields` replaces the names of technical fields with "other details". The history of members stays closed.

## Permissions

| Action                                                           | Permission            | Owner | Admin | Member | Viewer |
| ---------------------------------------------------------------- | --------------------- | ----- | ----- | ------ | ------ |
| See that an asset exists, and its general fields                 | `workspace:view`      | Yes   | Yes   | Yes    | Yes    |
| See technical details                                            | `assets:view-details` | Yes   | Yes   | Yes    | No     |
| Create, change, archive, restore, assign, relate, change several | `assets:manage`       | Yes   | Yes   | No     | No     |
| Manage locations and tags                                        | `assets:manage`       | Yes   | Yes   | No     | No     |
| Be responsible                                                   | `work:receive`        | Yes   | Yes   | Yes    | No     |

Being responsible gives **no** right to edit the asset.

**What a Viewer sees.** Approved in 10.2.1. Viewers may be customers, and addresses and serial numbers help an attacker. **General information** says that something exists, how important it is and who cares for it. **Restricted technical information** says how to reach it, what it consists of, where it stands and how it is connected.

| Information                                                                     | Viewer | Why                                                                               |
| ------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------- |
| Name, type, category, inventory number, status, criticality, responsible person | Yes    | Approved                                                                          |
| Environment, dates, archived                                                    | Yes    | Say nothing about the network                                                     |
| Health, later                                                                   | Yes    | Approved. The destination of a check stays hidden                                 |
| Addresses, ports, manufacturer, model, serial number, specifications            | No     | Approved                                                                          |
| External inventory number                                                       | No     | Belongs to another system, and may follow a pattern that tells more than intended |
| Description                                                                     | No     | Free text. People write addresses and names into it                               |
| Location                                                                        | No     | Says where a device stands. The list of locations is hidden as well               |
| Tags                                                                            | No     | Internal notes, such as "no backup". The list of tags is hidden as well           |
| Relationships                                                                   | No     | Describe the network                                                              |
| Who created it                                                                  | No     | Not needed                                                                        |

- **The contracts separate both.** `AssetResponse` is `{ asset, details }`, and a list item has the same two parts. For a Viewer, `details` is `null`, so there is no field that somebody could forget to remove. `ASSET_FIELD_PERMISSIONS` names every field of both, and a missing one is a compile error.
- **The query does not read them** either. `selectAssets` adds the restricted columns only for a role that has the permission.
- **TypeScript alone does not protect the answer.** It accepts a whole row of the database where `AssetOverview` is expected, and the additional columns would be sent. So `asset-rows.ts` builds every answer field by field, and a test compares the names of all fields that each role receives with a list written by hand. A new column reaches nobody by itself.
- **Sorting** reveals the order of values, and a cursor contains one. `ASSET_SORT_PERMISSIONS` allows only general fields for everybody. Sorting by a restricted field is a compile error.
- **Errors** name restricted values only in answers to changes. Everybody who may change assets also sees their details, which a test checks.
- **Other features** that name an asset, such as tasks, incidents, monitors, notifications and numbers on a start page, use `AssetReference`: ID, generated number, name and type. The address that a monitor checks is restricted.
- **Searching** by a hidden field would reveal it, one character after the other. `searchFields` allows Viewers only the name and the number. `forbiddenFilters` names filters that are refused, such as location and tag. Groups follow the same rule, so a Viewer cannot group by location. Numbers of results also count: a filter that is refused must not return a total.
- **Names stay visible.** Somebody who writes an address into the name shows it to everybody. The form should say so.

**Isolation.** Every query contains the `workspaceId` of `@CurrentWorkspace()`. IDs of people, locations, tags and assets from a request are looked up in this workspace, and the composite keys refuse everything else. An asset of another workspace gives the same `404 ASSET_NOT_FOUND` as an unknown one.

## API

The first seven rows are implemented. **The others are planned:** groups, locations and tags for 10.5, several assets and relationships for 10.7.

Below `/api/v1/workspaces/:workspaceId`. Contracts are in `packages/shared`, DTOs implement them. "View" is `workspace:view`, "Manage" is `assets:manage`.

| Method and path                                         | Permission | Request                            | Answer                                                                                   |
| ------------------------------------------------------- | ---------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /assets`                                           | View       | Filters, `sort`, `limit`, `cursor` | `{ items: AssetListItem[], nextCursor }`                                                 |
| `POST /assets`                                          | Manage     | `CreateAssetRequest` with `id`     | 201 `AssetResponse`, or 200 for a [repeated request](#repeated-and-conflicting-requests) |
| `GET /assets/:assetId`                                  | View       |                                    | `AssetResponse`                                                                          |
| `PATCH /assets/:assetId`                                | Manage     | `version` and the changed fields   | `AssetResponse`                                                                          |
| `POST /assets/:assetId/archive`, `/restore`             | Manage     | `version`                          | `AssetResponse`                                                                          |
| `GET /assets/:assetId/activity`                         | View       | `limit`, `cursor`                  | `AssetActivityResponse`, newest first                                                    |
| `GET /assets/groups`                                    | View       | `by`, and the same filters         | `{ items: [{ key, label, count }], total }`                                              |
| `POST /assets/bulk`                                     | Manage     | `assetIds` and one change          | `{ changed, unchanged }`                                                                 |
| `GET /assets/:assetId/relationships`                    | Details    |                                    | `{ items }`, at most 200                                                                 |
| `POST /assets/:assetId/relationships`                   | Manage     | `type`, `direction`, `assetId`     | 201 relationship                                                                         |
| `DELETE /assets/:assetId/relationships/:relationshipId` | Manage     |                                    | 204                                                                                      |
| `GET /locations`, `GET /tags`                           | Details    |                                    | `{ items }` with the number of assets. Limited by size                                   |
| `POST /locations`, `POST /tags`                         | Manage     | `name`, `parentId`                 | 201                                                                                      |
| `PATCH /locations/:locationId`, `/tags/:tagId`          | Manage     | `name`, `parentId`                 | The changed one                                                                          |
| `DELETE /locations/:locationId`, `/tags/:tagId`         | Manage     |                                    | `{ changedAssets }`                                                                      |

Responsibility, tags, addresses, status and location are fields of `PATCH`. They get no endpoints of their own. `addresses` and `tagIds` replace the whole list, which is short and protected by `version`.

`AssetListItem` contains the general fields and, with `assets:view-details`, the location, the first address and the tags. `AssetResponse` adds everything else. "View" gives access to the endpoint, and [what a Viewer sees](#permissions) limits its answer. `GET /locations`, `GET /tags` and relationships need `assets:view-details`.

**What a change means.** A field that is left out stays. `null` empties a field, and so does an empty text. `name`, `type`, `status`, `criticality`, `addresses` and `tagIds` cannot be `null`. `specs` contains only the fields that change. All problems of a request are reported together, with names such as `specs.memoryGb` and `addresses.0.value`. A request without an effect writes nothing, keeps `version` and adds no event.

**Another type.** Values that both types have stay. If the asset has values that the new type does not have, the answer is `FIELDS_NOT_SUPPORTED` and names all of them. The request has to empty each one with `null`, so nothing disappears without a decision. Sending a value for a field that the type does not have is a `VALIDATION_ERROR`.

**Structure.** `apps/api/src/modules/assets`:

| File                                                         | Task                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `assets.controller.ts`                                       | Endpoints, permissions and documentation                                             |
| `asset-request.dto.ts`, `asset-query.dto.ts`, `asset.dto.ts` | Shape of requests and answers                                                        |
| `asset-input.ts`                                             | Applies a request to an asset with the rules of `packages/domain`. Reads nothing     |
| `assets.service.ts`                                          | Transactions of all changes                                                          |
| `asset-directory.service.ts`                                 | List and details                                                                     |
| `asset-query.ts`                                             | Filters, search, order and cursor as SQL                                             |
| `asset-rows.ts`                                              | The columns for each kind of reader, and the only place that turns them into answers |
| `asset-activity.service.ts`                                  | History                                                                              |

Lists need conditions, orders and row comparisons that Prisma cannot express, so they use the SQL fragments of `packages/db`, where every value is a parameter.

### Errors

| Code                                                                               | Status   | When                                                                       |
| ---------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| `VALIDATION_ERROR`                                                                 | 400      | With a message for each field, also for specifications and the cursor      |
| `PERMISSION_DENIED`, `WORKSPACE_NOT_FOUND`                                         | 403, 404 | As today                                                                   |
| `ASSET_NOT_FOUND`, `LOCATION_NOT_FOUND`, `TAG_NOT_FOUND`, `RELATIONSHIP_NOT_FOUND` | 404      | Unknown or in another workspace                                            |
| `MEMBER_NOT_FOUND`, `MEMBER_CANNOT_RECEIVE_WORK`                                   | 404, 409 | The responsible person is no member, or a Viewer                           |
| `ASSET_CHANGED`                                                                    | 409      | `version` is old                                                           |
| `ASSET_ARCHIVED`                                                                   | 409      | Change of an archived asset                                                |
| `ASSET_ID_TAKEN`                                                                   | 409      | The ID exists with other content                                           |
| `EXTERNAL_INVENTORY_NUMBER_TAKEN`                                                  | 409      | Another asset of the workspace has it, maybe an archived one               |
| `FIELDS_NOT_SUPPORTED`, `RELATIONSHIP_NOT_SUPPORTED`                               | 409      | The new type does not fit                                                  |
| `RELATIONSHIP_EXISTS`, `RELATIONSHIP_CYCLE`, `LOCATION_CYCLE`, `LOCATION_TOO_DEEP` | 409      | The names of the constraints tell the API which one it is                  |
| `NAME_TAKEN`                                                                       | 409      | Location or tag                                                            |
| `LOCATION_NOT_EMPTY`                                                               | 409      | It has locations below                                                     |
| `ASSET_LIMIT_REACHED`                                                              | 409      | `WORKSPACE_MAX_ASSETS`, proposed as 10,000. Similar for locations and tags |

The codes of relationships, `NAME_TAKEN` and `LOCATION_…` belong to later phases, and so does `RELATIONSHIP_NOT_SUPPORTED`: as long as nobody can create relationships, a new type cannot break one.

Changes of assets have a rate limit of their own, because 200, as for members, is too few for somebody who registers an office. `ASSET_CHANGE_LIMIT_PER_USER` allows an account 2,000 requests in 15 minutes (`AUTH_RATE_LIMIT_WINDOW_SECONDS`), for all workspaces and the four changing endpoints together. Requests that change nothing, are invalid or get a conflict count as well. Reading and requests without the permission do not. [How the window works](authentication.md#rate-limits).

### Transactions

Every change runs in `DatabaseService.transaction` and writes its events there. The order of locks extends the [existing one](workspace-architecture.md#concurrency): account, workspace, membership, structure of the workspace, assets by ID, other rows, and the counter as late as possible because everybody who creates an asset waits for it. The limit has to be counted after it. A removal locks the assets of the person by ID with one statement. An assignment locks the membership of the new person with `FOR SHARE` before the asset, so both take the same order.

A creation reads its answer after the transaction, because others wait for the counter until it ends. **For 10.5:** assets check a location or tag without locking it. The foreign key refuses one that is deleted in this moment, so the endpoint that deletes them has to lock the structure, and assets have to answer with the right code.

**When access ends meanwhile.** The guard checks the membership, the role and that the workspace is active at the start of each request. Ordinary changes of assets do not check it again in the transaction, as [decided](workspace-architecture.md#concurrency) for running requests:

- Somebody who becomes a Viewer or is removed, or whose workspace is deleted, in this moment may finish the one request that has already passed the guard. It is saved completely, with its event and their name, and its answer still contains the details.
- Every later request is refused, with 403 or 404. A transaction may last 5 seconds, so nobody can use the old role for longer than a request that waits.
- What the change refers to is always checked under a lock: a Viewer or a former member never becomes responsible, and an archived asset does not change.
- A change that finishes in a deleted workspace is hidden with it, and exists after a restoration.

Tests hold a change back while each of the three happens. Phase 10.7 has to decide again for changes of several assets, because one request then does more (TD-30 in the [technical debt](technical-debt.md)). `WorkspaceAccessService.require` accepts a transaction for this.

### Repeated and conflicting requests

- **Creating twice.** The form chooses the ID with `crypto.randomUUID()` and keeps it for every attempt. If the row exists with the same creator and content, the API answers with it and 200. This also holds when both requests arrive at the same time, or when the first one took the last place. Every difference, also a later change of the asset, is `ASSET_ID_TAKEN`: then the client reads the asset with its ID. The key contains the workspace, so the ID says nothing about others.
- **Lost answer.** `withKnownOutcome` reads the asset with this ID, and knows for certain. Comparing names, as for workspaces, would be a guess.
- **Two people edit.** `PATCH`, archiving and restoring need the `version` that the person has seen. The API locks the row, compares, and answers `ASSET_CHANGED` when it differs, also when the request would change nothing. The trigger makes sure that no program can forget to count. After a conflict, the form shows the current values beside the own ones and keeps what was typed. It never overwrites silently.
- **Archiving twice** answers with the current state, whatever the `version` is, and adds no event. So a lost answer can be repeated.
- **Removing a member** at the same time increases `version`, so an open form cannot bring the person back by accident. The trigger refuses it as well.

## Finding assets

| Part        | Rule                                                                                                                                                                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Search**  | Part of the name, address, manufacturer and model, serial number, external number, without regard to case. `A-142` finds the generated number. `%` and `_` are ordinary characters. A complete address is also found in another spelling, such as `08-00-2B-01-02-03`                                              |
| **Filters** | Category, type, status, criticality, environment, responsible person or nobody, location, tag, archived. Several values of one filter mean "or", several filters "and". Several tags mean "and". A location includes those below it. All work today, but the lists to choose a location or tag from follow in 10.5 |
| **Sort**    | Name (default), number, last change (latest first), criticality (critical first). The ID always decides last, so the order is stable                                                                                                                                                                               |
| **Pages**   | 50, at most 100. A cursor contains the sort value and ID of the last row, and a digest of the workspace, order and filters. With others it is refused as `VALIDATION_ERROR`. It never contains the search                                                                                                          |
| **Total**   | Only from `GET /assets/groups`, so that each page does not count everything                                                                                                                                                                                                                                        |
| **Health**  | Joins the filters with monitoring                                                                                                                                                                                                                                                                                  |

The web application does it like the [members](members-and-invitations.md): a quarter of a second after the last key, with cancellation, and the previous rows stay until the answer arrives. A row that changes between two pages can appear twice, which is removed by ID, or be missed until the list is loaded again.

**Address of the page.** View, filters and the open asset are in the address, so a link shows the same. The text of the search is not, because it can be an IP address or a serial number, and the history of a browser keeps addresses.

### Measurements

Made on 2026-12-29 on the development computer (Windows 11, Docker) with PostgreSQL 17.12 and its default settings, in a disposable container with the real migration and invented data: 110,500 assets in 106 workspaces (one with 10,000, 100 with 1,000, five with 100), 221,000 addresses and 552,500 events. Each query ran 35 times over one connection, and the first five were left out. The times include the way to the client and reading the rows. **They compare designs and promise no capacity.**

| Query, first page of 50      | 100 assets | 1,000 assets | 10,000 assets | 10,000, 95 % below | Reads in the largest workspace        |
| ---------------------------- | ---------- | ------------ | ------------- | ------------------ | ------------------------------------- |
| By name                      | 1.1 ms     | 1.0 ms       | 1.0 ms        | 1.5 ms             | 51 rows                               |
| By name, near the end        | 1.0 ms     | 0.9 ms       | 1.0 ms        | 1.2 ms             | 51 rows                               |
| Latest changes               | 1.0 ms     | 1.1 ms       | 0.9 ms        | 1.1 ms             | 53 rows                               |
| By criticality, no index     | 1.0 ms     | 1.6 ms       | 6.3 ms        | 6.8 ms             | All 10,000                            |
| Archived (5 %)               | 0.7 ms     | 1.2 ms       | 1.9 ms        | 2.8 ms             | 4,228 rows of the index by name       |
| Inventory number             | 0.6 ms     | 0.5 ms       | 0.6 ms        | 0.6 ms             | 1 row                                 |
| Search in the name, no match | 0.7 ms     | 1.3 ms       | 6.8 ms        | 7.6 ms             | All 10,000                            |
| Search everywhere, no match  | 0.9 ms     | 2.1 ms       | 16.3 ms       | 19.0 ms            | All 10,000 and their 20,000 addresses |
| Search for a host name       | 0.9 ms     | 2.1 ms       | 15.7 ms       | 16.5 ms            | The same                              |
| Responsible person           | 0.7 ms     | 0.9 ms       | 1.4 ms        | 1.8 ms             | 429 rows                              |
| Nobody responsible           | 0.7 ms     | 1.0 ms       | 1.8 ms        | 2.4 ms             | 4,174 rows of the index by name       |
| Location with those below    | 1.1 ms     | 1.5 ms       | 2.0 ms        | 2.3 ms             | 382 assets in 191 places              |
| Tag                          | 0.8 ms     | 1.2 ms       | 2.5 ms        | 3.0 ms             | 500 rows                              |
| Relationships of one asset   | 0.7 ms     | 0.7 ms       | 0.7 ms        | 0.9 ms             | 9 rows                                |
| Activity of one asset        | 0.6 ms     | 0.6 ms       | 0.6 ms        | 0.7 ms             | 5 rows                                |

| Change                                                                                   | Time                      |
| ---------------------------------------------------------------------------------------- | ------------------------- |
| Creating one asset with number and check of the limit, 10,000 in the workspace, 50 times | 5.6 ms, 95 % below 7.6 ms |
| Taking 10,251 assets from one person, with one event for each                            | 1.7 s                     |

- **No query read rows of another workspace.** All plans start with the `workspaceId`.
- **Compared with 10.1**, the search takes 16 ms in place of 12, now with the way to the client and one more field. The naive search with `EXISTS` read the addresses of all workspaces then and took 70 ms. **The subquery must name the `workspaceId` itself**, and a test checks the plan.
- **The archive needs no index of its own.** It finds its first page through the names. An almost empty archive reads all 10,000 rows, as the search does.
- **Creating in one workspace happens one after another**, see below.

**Creating at the same time**, measured again in 10.2.1 with workspaces of equal size: 200 creations for each run, each with a generated and an external number, five runs, 10 connections. Median of the runs, and time of a single creation.

| Workspace     | Check of the limit          | One after another | 10 at once, one workspace      | 10 at once, ten workspaces |
| ------------- | --------------------------- | ----------------- | ------------------------------ | -------------------------- |
| 100 assets    | Always counts               | 272 a second      | 378 a second, 95 % below 60 ms | 1,443 a second, below 9 ms |
| 100 assets    | Counts only above the limit | 386               | 586, below 42 ms               | 1,757, below 8 ms          |
| 10,000 assets | Always counts               | 247               | 314, below 83 ms               | 1,414, below 10 ms         |
| 10,000 assets | Counts only above the limit | 374               | 590, below 38 ms               | 1,807, below 8 ms          |

- **One workspace is the limit, not the database.** Ten workspaces together are three to four and a half times as fast as one, because everybody in one workspace waits for its counter. For people who fill in forms, this is far more than enough.
- **What makes it worse:** a transaction that takes a number early and then does something slow. Take it late, and never wait for anything outside of the database.
- **An import** should reserve one block and create its rows in one transaction. Others in this workspace wait until it ends, so it should use blocks of limited size.
- **No sequence of PostgreSQL** is used. It would not wait, but leave gaps, and need one object for each workspace. That is not worth it at these numbers.
- Finding a complete external number takes 0.6 ms, and a part of it 4.9 ms among 10,000 assets.

**The API over HTTP**, measured on 2026-12-29 on the same computer with the real API in a process of its own, 10 connections and invented data: 38 workspaces, one with 9,900 assets close to its limit and 26 with 1,000. Each request ran 40 times. Median, and 95 % below, in milliseconds. The times include sign-in, access, JSON and the client.

| Request                       | 100 assets  | 1,000 assets | 9,900 assets | Statements | Answer |
| ----------------------------- | ----------- | ------------ | ------------ | ---------- | ------ |
| First page of 50              | 5.3 (5.8)   | 6.4 (7.2)    | 7.5 (11.0)   | 3          | 40 KB  |
| The same for a Viewer         | 4.4 (5.0)   | 4.3 (5.4)    | 5.3 (6.0)    | 3          | 24 KB  |
| Next page of 40               | 5.6 (7.0)   | 5.7 (7.0)    | 7.3 (8.5)    | 3          | 32 KB  |
| By criticality, no index      | 5.7 (6.7)   | 6.2 (7.2)    | 8.9 (9.7)    | 3          | 40 KB  |
| Search, no match              | 4.6 (5.6)   | 6.0 (6.9)    | 24.4 (25.4)  | 3          | 0 KB   |
| Search for a host name        | 4.6 (5.8)   | 6.4 (7.2)    | 24.8 (26.6)  | 3          | 1 KB   |
| Search for an external number | 5.0 (5.8)   | 6.4 (7.1)    | 24.3 (26.2)  | 3          | 1 KB   |
| Details                       | 4.1 (5.2)   | 4.1 (4.8)    | 4.9 (5.8)    | 3          | 1 KB   |
| Activity                      | 5.1 (7.3)   | 5.3 (6.3)    | 6.2 (8.5)    | 6          | 1 KB   |
| Create with name and type     | 9.6 (11.0)  | 9.5 (11.0)   | 13.5 (14.4)  | 9 or 10    | 1 KB   |
| Create with everything        | 12.2 (13.1) | 12.2 (14.2)  |              | 11         | 1 KB   |
| Change or assign              | 11.8 (13.7) | 11.4 (12.8)  | 12.6 (15.6)  | 11         | 1 KB   |
| Archive or restore            | 10.6 (12.1) | 10.7 (12.9)  | 11.5 (13.1)  | 11         | 1 KB   |

- **The number of statements does not depend on the number of rows.** Two of them are the session and the membership, and a list is a single one. `BEGIN` and `COMMIT` count as well.
- **Near the limit**, a creation counts all assets, which adds about 4 ms.
- **At the same time:** creating reached 106 a second one after another, 270 with 10 and 281 with 30 requests at once in one workspace, and 452 with 10 at once in ten workspaces. That is less than in the database alone, because the API and the client share the computer and each request needs two more statements. With 30 at once, half of the creations in one workspace took more than 95 ms. First pages of the largest workspace reached 624 a second and searches 318.
- **All 9,447 active assets** came back exactly once in 95 pages.

**Recommendation:** the `IN` query, without an extension and without a second copy of the data. Trigram indexes (`pg_trgm`) are the next step if real workspaces need it. In 10.1, they took 2 ms. They do not help with one or two characters.

| Assets | Expected experience                                                                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| 10     | Everything visible. Filters stay out of the way                                                                       |
| 100    | Search and one or two filters. Two pages                                                                              |
| 1,000  | Filters, groups and changing several at once become necessary                                                         |
| 10,000 | Search first. Nobody scrolls through 200 pages. The list must remove invisible rows from the page after a few hundred |

## Changing several assets

**First version:** responsible person, criticality, environment, status, location, adding and removing tags, archiving and restoring. One change at a time, for up to 200 chosen assets.

- **Selection** covers the rows that are loaded, also over several pages, and shows its number. Changing a filter clears it. "Everything that matches" is postponed: it needs a preview and an answer to what happens when the result changes meanwhile.
- **All or nothing**, in one transaction, with the rows locked by ID. If one asset is missing or archived, nothing changes, and the answer names them, so that the page can offer to continue without them. A half-finished change is harder to explain than a refused one.
- `version` is not compared, because the request sets one field on purpose. Assets that have the value already count as `unchanged` and get no event.
- **Confirmation** only for archiving, with the number. Everything else can be changed back.
- **Lost answer:** repeating is harmless, because the result is the same. The page still loads the list first.

No editing in the cells of the table.

## Import, export and extensions

| Later                 | What Phase 10 prepares                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSV and Excel import  | Definitions that can check a row outside of a request, a counter that reserves several numbers, and external inventory numbers to recognize rows. Import needs a preview and creates locations and tags only when asked |
| CSV export            | Permission to be decided. Cells that begin with `=`, `+`, `-` or `@` must be made harmless                                                                                                                              |
| QR and bar codes      | The number and an address with the ID. A code must not give access                                                                                                                                                      |
| Photos and files      | Nothing. They need storage, limits, a scan and a retention                                                                                                                                                              |
| Own fields and types  | `specs` and base types. Own fields get a separate column, so that their names cannot collide                                                                                                                            |
| Templates             | A saved request to create                                                                                                                                                                                               |
| Procurement, warranty | A table and a permission of their own                                                                                                                                                                                   |

## Web application

### Addresses

| Path                                            | Page                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `/w/:workspaceId/assets`                        | List. `?view=split` and `?view=groups&by=…` are the other views   |
| `?asset=<ID>`                                   | Opens the details beside the list                                 |
| `/w/:workspaceId/assets/:assetId`               | The details as a page, for links and phones                       |
| `/w/:workspaceId/assets/new`, `…/:assetId/edit` | Form, with an address so that a reload does not lose the way back |
| `/w/:workspaceId/settings/locations`, `…/tags`  | Managing them, for Owners and Admins                              |

Code goes into `features/assets`, with small features for locations and tags. The three do not import each other: pages connect them, and shared requests are in `lib`.

### Views

| View       | For                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------- |
| **List**   | Finding, comparing, choosing several. A click opens a panel beside it                    |
| **Split**  | Going through assets one after another, with `J` and `K`                                 |
| **Groups** | "What has nobody responsible?" Opens with numbers from the API, and loads rows on demand |

**The list should be the default**, unlike in the prototype. Its split view is good because each row shows health and the last 24 hours. Without monitoring, only names remain there, and the first task is to complete and compare an inventory. The question should be asked again when health exists.

Groups come from the API, because the page never has all assets. An asset with two tags would appear twice, so there is no grouping by tag.

### What the API means for pages

Results of the audit in 10.3.1. Nothing here needs another endpoint before 10.6, except the planned ones.

| Situation            | What the page does                                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form for a type      | Built from `technicalFieldsOf`, `SPEC_FIELDS` and `ASSET_LIMITS` in `packages/domain`. No endpoint describes types                                                                                                   |
| Responsible person   | `GET /members` with its search. It has one role at a time and no filter for "may receive work", so the page leaves out Viewers by the permission of their role                                                       |
| `ASSET_CHANGED`      | The answer does not contain the current asset. Read it again, and the latest entries of the activity for who changed which fields                                                                                    |
| `ASSET_ID_TAKEN`     | After a lost answer, read the asset with this ID. It exists, and somebody has changed it already                                                                                                                     |
| Repeated creation    | 200 also when the asset has been archived meanwhile. Look at `archivedAt`                                                                                                                                            |
| External number used | The answer does not say by which asset. Search for the number, once among active and once among archived assets, because one list never contains both                                                                |
| Nothing found        | An empty list does not tell whether the workspace is empty. Without filters it means "no active assets", and `?archived=true&limit=1` tells whether there are archived ones                                          |
| Numbers              | There is no total before `GET /assets/groups` (10.5). Show "50 loaded", never "50 assets"                                                                                                                            |
| Refused cursor       | A 400 for `cursor` means that filters or order have changed. Start with the first page                                                                                                                               |
| Role changes         | A Viewer who still sends a filter for a location or tag gets 403 that names it. Remove these filters when `assets:view-details` is missing                                                                           |
| Errors               | Every `VALIDATION_ERROR`, and the 409 for external numbers and unsupported fields, has `errors` with names of fields, such as `addresses.0.value`. Addresses that are no objects at all are reported for `addresses` |
| First responsible    | The entry "created" does not name the first responsible person. Only later changes have an entry                                                                                                                     |

### Details

| Section                      | Phase 10                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| Overview                     | Status, criticality, environment, responsible person, location, addresses, tags, description |
| Specifications               | The filled-in fields, and one line about what is missing for people who can add it           |
| Relationships                | Grouped by label, with links                                                                 |
| Activity                     | From the events                                                                              |
| Monitoring, Incidents, Tasks | **Not shown.** They come with their features. No empty tabs and no invented numbers          |
| Settings                     | Not a section. Editing and archiving are actions of the page                                 |

### States

| Situation                   | Page                                                                |
| --------------------------- | ------------------------------------------------------------------- |
| No assets, may create       | One sentence and three starts: website, server, another type        |
| No assets, may not          | Says that Owners and Admins add them                                |
| Nothing found               | Names the filters and offers to remove them                         |
| Nobody responsible          | "Nobody", never an empty cell, and a filter                         |
| Missing details             | Quiet. No percentage of completeness, which rewards invented values |
| Archived                    | A notice with the date and "Restore". No other actions              |
| Lost access, network errors | The existing parts, `checkAccess` and `Notice`                      |

### Design

The frame, tokens and parts of the [design system](design-system.md) and Watchroom stay.

- **One line of tools:** search, filters, view. Filters appear as removable parts, and the less common ones are in a menu.
- **Quiet table:** name with the icon and number, type, status, criticality, responsible person, location. Only what differs from the normal case gets emphasis: "Active" and "Medium" are gray. Status and criticality always have a word, and never use the colors of health.
- **Progressive:** four to seven fields at first, the rest behind "More details".
- **Keyboard:** the table is a real table with links and checkboxes. `J` and `K` move in the split view only, and shortcuts with a single character can be turned off or need the focus in the list (WCAG 2.1.4).
- **Motion:** none for filtering, selecting and changing the view. They happen too often.

| Width          | Behavior                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| From 1280 px   | Table with all columns, and the panel beside it                                                         |
| 768 to 1279 px | Fewer columns. The panel lies over the table. No split view below about 1024 px                         |
| Below 768 px   | Two lines for each asset, details as a page, filters in a sheet. Selecting several starts with a button |
| Text at 200 %  | As for narrow windows. Only the table may scroll sideways, inside its frame                             |

Rows follow the `--density-` variables. Targets are 44 px for fingers. The design phase decides the details with prototypes.

## Growth

### Results of checks

A row of `CheckResult` with its index took **198 bytes** in the measurement above, with 1,008,000 rows. The rest is calculated from it, assuming today's columns, 30 days, and no other load.

| Monitors | Interval | Checks each second | Rows a day | Rows in 30 days | Size of 30 days |
| -------- | -------- | ------------------ | ---------- | --------------- | --------------- |
| 100      | 1 min    | 1.7                | 144,000    | 4.3 million     | 0.9 GB          |
| 1,000    | 5 min    | 3.3                | 288,000    | 8.6 million     | 1.7 GB          |
| 1,000    | 1 min    | 17                 | 1,440,000  | 43 million      | 8.6 GB          |
| 10,000   | 5 min    | 33                 | 2,880,000  | 86 million      | 17 GB           |
| 10,000   | 1 min    | 167                | 14,400,000 | 432 million     | 86 GB           |

Hourly summaries of 1,000 monitors are 8.8 million rows a year, about 1.3 GB if a row takes 150 bytes. So long periods are cheap when single results are deleted early. If all 10,000 monitors at 1 minute ran into a timeout of 5 seconds, 833 checks would run at once, which is a question for the worker and not for the database.

### When something else is needed

| Technology     | When                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| More indexes   | A measured query needs one. `pg_trgm` for search                                                                                                    |
| Partitions     | Decide with the storage of results. Only because old days can then be removed at once. PostgreSQL recommends them for tables larger than the memory |
| Worker process | With monitoring. Same code, database and repository                                                                                                 |
| WebSockets     | With health that changes while somebody looks. Assets change rarely enough                                                                          |
| Redis          | With a second API process, if counting limits in PostgreSQL is measured as too slow (TD-13)                                                         |
| RabbitMQ       | With several independent consumers. PostgreSQL can hand out 167 checks a second with `FOR UPDATE SKIP LOCKED`, which still has to be measured       |
| Python agents  | After HTTP monitoring. The only way into private networks                                                                                           |

**The modular monolith stays.** Assets are ordinary rows, and nothing here needs another service. What grows is the history of checks and of events: a change of 200 assets writes 200 events that nobody can delete today (TD-12).

## Migration

**Implemented** as one migration in one transaction, `20261229090000_asset_foundation`. All tables came at once, also the one for relationships, because their rules belong together.

- Applied migrations stay unchanged, and every row and reference is kept.
- **`kind` became `type`** by converting the column: `SERVER` stays. `SERVICE` becomes `OTHER_SERVICE`, and `COMPUTER` and `NETWORK_DEVICE` become `OTHER_HARDWARE`, because guessing between a desktop and a laptop would invent facts. The old enum is removed, so the difference between the last two is lost. See [older general kinds](#older-general-kinds).
- Existing assets get numbers in the order of name and ID, the time of the migration as creation date, an empty `createdById` and no events.
- Names that break the new rules **stop** the migration with a message and change nothing. See the [operations guide](database-operations.md#existing-assets).
- **Prisma** would have dropped `kind` and failed on existing rows, so the SQL was written by hand. Prisma 7.10 compares ordinary and partial indexes, and reports a changed predicate. It does **not** notice indexes on expressions and `NULLS NOT DISTINCT`. The schema therefore uses neither, stores `nameKey` as a column, and `db:verify` reports such indexes.
- `WorkspaceEvent` got an index. On a large table, that blocks changes for a moment.
- **The external number** came with a second migration, `20261229150000_external_inventory_number`. It only adds two empty columns, an index and a rule. No existing asset gets a value.
- **Way back:** before a release with real data, a [backup](database-operations.md).

### Older general kinds

`COMPUTER` and `NETWORK_DEVICE` both became "Other hardware". The migration has been applied, so it stays as it is, and **a database that it has converted contains nothing that tells them apart**. A later migration cannot bring it back and must not pretend to.

**Who is concerned:** only databases with such rows from before Phase 10.2. No release had an endpoint or a page that creates assets, so somebody must have written them into the database directly. The development database had none.

| Way                                                            | For                                      | Against                                                                                                                                                                                                                |
| -------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Note them before the upgrade** (chosen)                      | Exact, no change of the schema, no guess | Somebody has to run a [query](database-operations.md#existing-assets)                                                                                                                                                  |
| New types "Other computer" and "Other network device"          | Useful also for new assets               | Does not help converted rows. Two more types that nobody asked for, and "Other hardware" stays necessary                                                                                                               |
| A migration that runs before the conversion and keeps the kind | Automatic                                | Its name would have to be older than an applied one. `migrate dev` then wants to reset development databases, and it needs a special case where `kind` is gone. A permanent column for rows that probably do not exist |
| Change the applied migration                                   | Simple                                   | Not allowed. Databases would differ without anybody noticing                                                                                                                                                           |

After an upgrade without a note, `"type" = 'OTHER_HARDWARE'` with an empty `createdById` finds the rows to look at. A person can then choose the exact type, which an asset can change at any time.

**For later changes of types:** a migration that merges values has to keep the old value or stop when rows would lose information. New values can be added without touching rows.

## Testing

Only invented data and disposable databases, never the development database.

**Implemented**

| Level    | Where                                                                          | Covers                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain   | `packages/domain/src/assets/*.test.ts`                                         | All 25 types with their exact fields and largest values, older specifications, addresses, external numbers, combinations, events, what Viewers see                                                                                                        |
| Database | `packages/db/asset-cases.mjs`, in PGlite and PostgreSQL                        | Each rule with a row that breaks it, references across workspaces, archive, deleted workspaces, history                                                                                                                                                   |
| Database | `packages/db/assets.integration.test.mjs`                                      | Migration with older rows, drift, and parallel connections: generated and external numbers, limits, versions, archiving against editing, equal addresses, assigning against removing and demoting, circles, equal names and relationships, order of locks |
| API      | `asset-foundation.test.ts`, `workspace-members.test.ts` in `apps/api/test/e2e` | Definitions and database agree on values, addresses, texts, external numbers, limits and the largest specifications of each type. Events and `version` when a member leaves, also with 10,000 assets                                                      |
| API      | `apps/api/test/unit/assets.test.ts`                                            | Applying a request, all 25 types with every allowed and refused field, shape of requests and filters, changed cursors                                                                                                                                     |
| API      | `assets.test.ts` in `apps/api/test/e2e`                                        | Exact fields for each role, search, filters, every order over all pages, changes, types, addresses, archive, history, documentation, no network connection, plan of the search                                                                            |
| API      | `asset-concurrency.test.ts` in `apps/api/test/e2e`                             | The same creation several times, limit, equal versions, assigning against demoting and removing, people who left, deleted and restored workspaces, losing access while a change waits, rate limit                                                         |
| API      | `workspace-permissions.test.ts` in `apps/api/test/e2e`                         | Every endpoint for each role, for people outside and for a deleted workspace. Refused requests change nothing                                                                                                                                             |

**Planned with their phases**

| Level       | Covers                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| API         | Locations, tags and groups (10.5), relationships and several assets (10.7), in the same way                                                      |
| Web         | Forms for each kind of type, changed type with lost fields, conflict, lost answer, filters in the address, nothing shown before the confirmation |
| Browser     | The journeys below in three browsers, both widths of the sidebar, keyboard, axe in both themes, 320 px and text at 200 %                         |
| Performance | A repeatable script with 10,000 assets checks plans and rows read, not times, because times depend on the computer                               |

**Journeys**

1. A new Owner registers a website with a name and a URL, and finds it again.
2. An Admin registers a server with details, a location, tags and a responsible person. A Viewer sees it without technical details and cannot change it.
3. The responsible person leaves. The asset has nobody, its activity says why, and an Admin assigns several at once.
4. An Admin changes a type and reads what is lost.
5. Two Admins edit the same asset. The second one sees the conflict and loses nothing.
6. An asset is archived, found in the archive and restored with its relationships.
7. Somebody with two workspaces switches, and sees no asset, tag or location of the other one, also with a late answer.

## Implementation

The approved order differs from the first proposal in two places:

- **Design comes before the grouping, the bulk changes and the relationships.** Their API depends on how they are used, and the prototype was made before these requirements.
- **Relationships and bulk changes go through all layers in one step, after the inventory works.** Otherwise two phases of API wait for a page, and mistakes are found late.

| Phase                              | Objective                                       | Depends on                |
| ---------------------------------- | ----------------------------------------------- | ------------------------- |
| 10.1 Architecture                  | This plan. **Done**                             |                           |
| 10.2 Database, domain, contracts   | Foundation without endpoints. **Done**          | Decisions                 |
| 10.3 Core API                      | Assets can be managed through the API. **Done** | 10.2                      |
| 10.4 Design                        | Approved prototype                              | 10.1. Can run beside 10.3 |
| 10.5 Organization API              | Locations, tags, groups                         | 10.3, 10.4                |
| 10.6 Inventory                     | **First usable version**                        | 10.4, 10.5                |
| 10.7 Relationships, several assets | Both, through all layers                        | 10.6                      |
| 10.8 Audit                         | Proof that everything works together            | 10.7                      |

**10.2 Database, domain, contracts** — done

- _Database:_ one migration with all tables. _Domain, contracts:_ types, fields, addresses, relationships, events, visibility. _Backend:_ settings for the limits, and events for each asset when a member leaves. _Frontend:_ the new permission in the table of roles.
- TD-01 and TD-02 are solved for `Asset`.

**10.2.1 Finalization** — done

- _Database:_ external inventory number. _Domain, contracts:_ its rules, orders for Viewers, refusal of broken Unicode. _Tests:_ all types, more parallel changes. _API, frontend:_ none.

**10.3 Core API** — done

- _Database:_ none. _Domain:_ names must be visible and must not contain marks that reverse text, as for workspaces. _Contracts:_ `ChangeAssetArchiveRequest`. _Backend:_ list, details, creating, changing, archiving, restoring, activity, the limit of assets, what Viewers see. _Frontend:_ none.
- **Different from the plan:** archiving and restoring need the `version`, so that nobody archives an asset that somebody else has just changed. Approved, together with the rate limit and `ASSET_ID_TAKEN` for a repeated creation after a later change.

**10.3.1 Audit of the core API** — done

- _Backend:_ lists inside of `addresses` and cursors with an impossible time get 400 and not 500. A removal of a member that had to wait does not turn back `updatedAt`. _Database, contracts, frontend:_ none.
- Checked beyond the permanent tests: every character of Unicode against the rules of the database, 400 random combinations of filters, orders and pages against a second implementation, and the history after 540 random operations at the same time.

**10.4 Design**

- _Frontend:_ prototypes below `/dev` only, for the views, both forms, conflicts, selection, relationships and phones. _Database, backend:_ none.
- _Must cover:_ the [situations that follow from the API](#what-the-api-means-for-pages), such as conflicts, empty lists and lists without a total.
- _Tests:_ keyboard, themes, 320 px, 200 %.
- _Done when_ the design is approved, including the default view.
- _Risk:_ designing for health that does not exist. The prototype gets the states without monitoring first.

**10.5 Organization API**

- _Backend:_ locations, tags, groups, activity. _Database:_ events for deleted locations and tags. _Frontend:_ none.
- _Tests:_ circles, moving, deleting with archived assets, equal names, filters with places below.
- _Done when_ every filter of the approved design has an endpoint and a test.
- _Risk:_ two moves at once. The lock is tested.

**10.6 Inventory**

- _Frontend:_ list, filters, panel and page of an asset, forms, archive, pages for locations and tags, entry in the navigation. _Backend:_ corrections only. _Database:_ none.
- _Must cover:_ all [situations that follow from the API](#what-the-api-means-for-pages).
- _Tests:_ journeys 1, 2, 4 to 7, accessibility, both densities.
- _Done when_ a new user can build and maintain an inventory. This step may be split into the list with details and the forms if it becomes too large.
- _Risk:_ the largest step.

**10.7 Relationships, several assets**

- _Database:_ none expected. _Backend:_ relationships and `bulk`. _Frontend:_ section Relationships, selection, split and groups.
- _Decide first:_ when the permission is checked again (TD-30), and what the rate limit counts (TD-31). See the [technical debt](technical-debt.md).
- _Must enforce:_ no new relationship with an archived asset. Lock both assets by ID with `FOR SHARE` before checking, because the foreign key does not wait for somebody who archives one.
- _Tests:_ circles at the same time, archiving while relating, all or nothing, journey 3 and 6.
- _Done when_ both work through the page, and 200 assets change in one request.
- _Risk:_ confusing directions. The dialog shows the sentence that will be saved, such as "Website depends on API".

**10.8 Audit**

- Review of security and isolation, script with 10,000 assets, all browsers, documentation, technical debt.
- _Done when_ the open points are fixed or registered.

**Essential:** everything up to 10.6, and relationships because they are approved. **Can be left out without damage:** split view, grouping by more than responsible person, type, location and criticality, removing tags from several assets, numbers beside locations and tags.

## Postponed

Procurement and warranty, own types and fields, import and export, codes, files, templates, several responsible people, watchers, teams, network interfaces, the map, conclusions from relationships, planned maintenance, health, saved filters, "everything that matches", permanent deletion.

## Risks

| Risk                                                   | Answer                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| The inventory is out of date after a month             | Few required fields, "last change" as a sort, changing several at once. No promise of completeness |
| People expect monitoring after entering a URL          | The form says that registering does not check it                                                   |
| Private addresses cannot be checked by a hosted worker | Say it before monitoring is sold. Agents                                                           |
| Monitoring starts with the old key                     | TD-25 blocks its first version                                                                     |
| Secrets in descriptions                                | No fields, refused URLs, a hint, no values in the history                                          |
| JSON becomes a dump                                    | Only defined fields, one place that writes, a limit of size                                        |
| The history grows and cannot be deleted                | No events without a change. TD-12 stays open                                                       |
| Phase 10.6 becomes too large                           | A defined place to split it                                                                        |

## Decisions

Approved for Phase 10.2.

| #   | Decision                                                                                                                                                                                                                            | State                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | **Archived is a separate property.** Restoring brings back the status and everything else                                                                                                                                           | Database and rules                                                    |
| 2   | **Four kinds of relationships.** "Runs on" covers "Hosted on". Circles only for "Depends on", and rings for "Connected to"                                                                                                          | Database and rules                                                    |
| 3   | **Specifications** as columns, validated JSON and tables for what repeats, with a [way to change the fields](#specifications)                                                                                                       | Database and rules                                                    |
| 4   | **Order of the phases** as [above](#implementation)                                                                                                                                                                                 |                                                                       |
| 5   | **List as the default view.** Split and groups are available. The application should later remember the view for each workspace. Today, only two IDs of a workspace may be in the storage of the browser, so 10.6 changes that rule | Planned                                                               |
| 6   | **Only name and type are required**                                                                                                                                                                                                 | Database and contracts                                                |
| 7   | **Inventory numbers** are generated, unique in the workspace, stable and never given again                                                                                                                                          | [Database](#inventory-numbers)                                        |
| 8   | **Viewers do not see technical details**, also not through search, filters, activity or summaries. Changed from the proposal, and [confirmed in detail](#permissions) in 10.2.1                                                     | [Permission, rules, contracts](#permissions). The API must enforce it |
| 9   | **Activity for everybody**, with the same limits for Viewers. People who left are "Former member"                                                                                                                                   | Rules and contracts                                                   |
| 10  | **Changing several is all or nothing**, up to 200                                                                                                                                                                                   | Planned                                                               |
| 11  | **Several monitors** come with the monitoring phase (TD-25). Nothing new relies on one. How failures of several monitors become incidents is **undecided** until incidents are planned                                              | Planned                                                               |
| 12  | **Limits** of 10,000 assets, 1,000 locations and 200 tags for each workspace, as settings. Archived assets count. For all workspaces alike, changed with a restart of the API                                                       | [Settings](#limits). The API must enforce them                        |
| 13  | **External inventory number**, optional and unique in the workspace without regard to case, beside the generated one. Added in 10.2.1                                                                                               | [Database, rules, contracts](#external-inventory-numbers)             |
