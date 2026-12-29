import { Injectable, Logger } from '@nestjs/common';
import {
  type DatabaseTransaction,
  isUniqueViolation,
  reserveInventoryNumbers,
} from '@nodewatch/db';
import {
  archiveChange,
  assetChangeEvents,
  type AssetEvent,
  type AssetState,
  hasPermission,
  isEditable,
  readSpecs,
  SPECS_VERSION,
} from '@nodewatch/domain';
import type { AssetAddress, AssetResponse, WorkspaceRole } from '@nodewatch/shared';
import { ApiException } from '../../common/errors/api-exception.js';
import { parseUuid } from '../../common/validation/uuid.js';
import { AppConfig } from '../../config/app-config.js';
import { DatabaseService } from '../../database/database.service.js';
import type { WorkspaceAccess } from '../workspaces/access/workspace-access.service.js';
import { memberNotFound } from '../workspaces/errors.js';
import { WorkspaceEventsService } from '../workspaces/workspace-events.service.js';
import { AssetDirectoryService } from './asset-directory.service.js';
import { applyInput, newAsset } from './asset-input.js';
import type { CreateAssetDto, UpdateAssetDto } from './asset-request.dto.js';
import {
  assetArchived,
  assetChanged,
  assetIdTaken,
  assetLimitReached,
  assetNotFound,
  externalNumberTaken,
  fieldsNotSupported,
  invalidData,
  locationNotFound,
  memberCannotReceiveWork,
  tagNotFound,
} from './errors.js';

const EXTERNAL_NUMBER_INDEX = 'Asset_workspaceId_externalInventoryKey_key';

const ADDRESS = { kind: true, value: true, port: true, label: true } as const;
/** Everything that a change depends on. */
const STORED = {
  name: true,
  type: true,
  status: true,
  criticality: true,
  environment: true,
  externalInventoryNumber: true,
  description: true,
  manufacturer: true,
  model: true,
  serialNumber: true,
  specs: true,
  specsVersion: true,
  ownerId: true,
  locationId: true,
  createdById: true,
  archivedAt: true,
  version: true,
  addresses: { select: { id: true, position: true, ...ADDRESS }, orderBy: { position: 'asc' } },
  tags: { select: { tagId: true } },
} as const;

/** The columns of a state, apart from the external number, whose key only a request can bring. */
function columnsOf(state: AssetState) {
  const { name, type, status, criticality, environment, description } = state;
  const { manufacturer, model, serialNumber, responsibleId: ownerId, locationId } = state;
  return {
    ...{ name, type, status, criticality, environment, description },
    ...{ manufacturer, model, serialNumber, ownerId, locationId },
  };
}

const specsOf = ({ specs }: AssetState) => ({ specs: { ...specs }, specsVersion: SPECS_VERSION });

const addressKey = ({ kind, value, port, label }: AssetAddress, position: number) =>
  JSON.stringify([position, kind, value, port, label]);

/** Creates and changes assets. The guard has checked the permission `assets:manage`. */
@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);
  private readonly maxAssets: number;

  constructor(
    private readonly database: DatabaseService,
    private readonly directory: AssetDirectoryService,
    private readonly events: WorkspaceEventsService,
    { assets }: AppConfig,
  ) {
    this.maxAssets = assets.maxPerWorkspace;
  }

  /**
   * Creates an asset, or returns the one that an earlier attempt with the same ID has created. So a
   * client that got no answer can repeat its request, and never gets a second asset.
   */
  async create(
    access: WorkspaceAccess,
    { id, ...input }: CreateAssetDto,
  ): Promise<{ response: AssetResponse<Date>; isNew: boolean }> {
    const { workspaceId, userId } = access;
    const { state, externalInventoryKey = null, errors } = applyInput(newAsset(input.type), input);
    if (errors.length > 0) throw invalidData(errors);

    if (await this.isRepeated(access, id, state)) {
      return { response: await this.directory.get(access, id), isNew: false };
    }
    try {
      await this.database.transaction(async (tx) => {
        await this.checkReferences(workspaceId, state, tx);
        // From here on, others who create assets in this workspace wait.
        const inventoryNumber = await reserveInventoryNumbers(tx, workspaceId);
        await this.checkLimit(workspaceId, inventoryNumber, tx);
        const { externalInventoryNumber } = state;
        await tx.asset.create({
          data: {
            ...{ workspaceId, id, inventoryNumber, createdById: userId },
            ...{ externalInventoryNumber, externalInventoryKey },
            ...columnsOf(state),
            ...specsOf(state),
          },
          select: { id: true },
        });
        await this.writeAddresses(workspaceId, id, [], state.addresses, tx);
        await this.writeTags(workspaceId, id, [], state.tagIds, tx);
        const { type: assetType, responsibleId } = state;
        const created = { type: 'ASSET_CREATED', metadata: { assetType, responsibleId } } as const;
        await this.record(access, id, [created], tx);
      });
    } catch (error) {
      // The same request may have been saved while this one waited. It also explains why the external
      // number is taken or the workspace is full.
      const isCollision =
        isUniqueViolation(error) ||
        (error instanceof ApiException && error.code === 'ASSET_LIMIT_REACHED');
      if (isCollision && (await this.isRepeated(access, id, state))) {
        return { response: await this.directory.get(access, id), isNew: false };
      }
      throw this.explain(error);
    }
    this.logger.log('Asset created', { workspaceId, assetId: id, userId });
    // After the transaction, because it holds the counter of the workspace.
    return { response: await this.directory.get(access, id), isNew: true };
  }

  /** Changes what the request contains, if nobody else has changed the asset since it was read. */
  async update(
    access: WorkspaceAccess,
    id: string,
    { version, ...input }: UpdateAssetDto,
  ): Promise<AssetResponse<Date>> {
    const { workspaceId, userId } = access;
    const assetId = parseUuid(id);
    if (!assetId) throw assetNotFound();
    let hasChanged = false;
    let response;
    try {
      response = await this.database.transaction(async (tx) => {
        hasChanged = false;
        // Before the asset, as a removal of the member does. Otherwise both could block each other.
        const role = input.responsibleId
          ? await this.lockMember(workspaceId, input.responsibleId, tx)
          : undefined;
        const stored = await this.lockAsset(workspaceId, assetId, tx);
        if (!isEditable(stored)) throw assetArchived();
        if (stored.version !== version) throw assetChanged();

        const { state, externalInventoryKey, errors, unsupported } = applyInput(
          stored.state,
          input,
        );
        if (errors.length > 0) throw invalidData(errors);
        if (unsupported.length > 0) throw fieldsNotSupported(unsupported);
        const events = assetChangeEvents(stored.state, state);
        if (events.length === 0) return this.directory.get(access, assetId, tx);

        if (state.responsibleId !== stored.state.responsibleId) this.checkRole(state, role);
        await this.checkPlaces(workspaceId, stored.state, state, tx);
        const fields = events.flatMap((event) =>
          event.type === 'ASSET_UPDATED' ? event.metadata.fields : [],
        );
        const { externalInventoryNumber } = state;
        await tx.asset.update({
          where: { workspaceId_id: { workspaceId, id: assetId } },
          data: {
            ...columnsOf(state),
            ...(externalInventoryKey !== undefined && {
              ...{ externalInventoryNumber, externalInventoryKey },
            }),
            // Specifications of an older version stay as they are until somebody edits them.
            ...(fields.includes('specs') && specsOf(state)),
            ...(state.status !== stored.state.status && { statusChangedAt: new Date() }),
            version: { increment: 1 },
          },
          select: { id: true },
        });
        if (fields.includes('addresses')) {
          await this.writeAddresses(workspaceId, assetId, stored.addresses, state.addresses, tx);
        }
        if (fields.includes('tags')) {
          await this.writeTags(workspaceId, assetId, stored.state.tagIds, state.tagIds, tx);
        }
        await this.record(access, assetId, events, tx);
        hasChanged = true;
        return this.directory.get(access, assetId, tx);
      });
    } catch (error) {
      throw this.explain(error);
    }
    if (hasChanged) this.logger.log('Asset changed', { workspaceId, assetId, userId });
    return response;
  }

  /**
   * Archives or restores an asset. When it is in that state already, the answer is the same and
   * nothing changes, whatever the version is. So a request without an answer can be repeated.
   */
  async setArchived(
    access: WorkspaceAccess,
    id: string,
    version: number,
    archive: boolean,
  ): Promise<AssetResponse<Date>> {
    const { workspaceId, userId } = access;
    const assetId = parseUuid(id);
    if (!assetId) throw assetNotFound();
    let hasChanged = false;
    const response = await this.database.transaction(async (tx) => {
      const stored = await this.lockAsset(workspaceId, assetId, tx);
      const change = archiveChange(stored, archive, new Date());
      hasChanged = change !== null;
      if (change) {
        if (stored.version !== version) throw assetChanged();
        await tx.asset.update({
          where: { workspaceId_id: { workspaceId, id: assetId } },
          data: { archivedAt: change.archivedAt, version: { increment: 1 } },
          select: { id: true },
        });
        const type = archive ? 'ASSET_ARCHIVED' : 'ASSET_RESTORED';
        await this.record(access, assetId, [{ type, metadata: {} }], tx);
      }
      return this.directory.get(access, assetId, tx);
    });
    if (hasChanged) {
      const message = archive ? 'Asset archived' : 'Asset restored';
      this.logger.log(message, { workspaceId, assetId, userId });
    }
    return response;
  }

  /**
   * Whether the asset exists exactly as requested, by the same person.
   *
   * @throws {ApiException} when it exists and differs.
   */
  private async isRepeated(
    { workspaceId, userId }: WorkspaceAccess,
    id: string,
    requested: AssetState,
  ): Promise<boolean> {
    const stored = await this.read(workspaceId, id, this.database.client);
    if (!stored) return false;
    const isSame =
      stored.createdById === userId && assetChangeEvents(stored.state, requested).length === 0;
    if (!isSame) throw assetIdTaken();
    return true;
  }

  private async read(workspaceId: string, id: string, db: DatabaseTransaction) {
    const row = await db.asset.findUnique({
      where: { workspaceId_id: { workspaceId, id } },
      select: STORED,
    });
    if (!row) return undefined;
    const { ownerId, specs, specsVersion, tags, addresses, ...columns } = row;
    const { createdById, archivedAt, version, ...fields } = columns;
    const state: AssetState = {
      ...fields,
      responsibleId: ownerId,
      specs: readSpecs(specs as Record<string, unknown>, specsVersion).specs,
      addresses: addresses.map(({ kind, value, port, label }) => ({ kind, value, port, label })),
      tagIds: tags.map(({ tagId }) => tagId),
    };
    return { state, addresses, createdById, archivedAt, version };
  }

  /** Makes others who change the asset wait, and reads it in a statement of its own afterwards. */
  private async lockAsset(workspaceId: string, id: string, tx: DatabaseTransaction) {
    await tx.$queryRaw`
      SELECT 1 FROM "Asset" WHERE "workspaceId" = ${workspaceId}::uuid AND id = ${id}::uuid
      FOR NO KEY UPDATE`;
    const stored = await this.read(workspaceId, id, tx);
    if (!stored) throw assetNotFound();
    return stored;
  }

  /** Keeps the member and their role as they are until the transaction ends. */
  private async lockMember(
    workspaceId: string,
    userId: string,
    tx: DatabaseTransaction,
  ): Promise<WorkspaceRole | undefined> {
    const [member] = await tx.$queryRaw<{ role: WorkspaceRole }[]>`
      SELECT role::text AS role FROM "Membership"
      WHERE "workspaceId" = ${workspaceId}::uuid AND "userId" = ${userId}::uuid FOR SHARE`;
    return member?.role;
  }

  private checkRole({ responsibleId }: AssetState, role: WorkspaceRole | undefined): void {
    if (responsibleId === null) return;
    if (!role) throw memberNotFound();
    if (!hasPermission(role, 'work:receive')) throw memberCannotReceiveWork();
  }

  private async checkReferences(
    workspaceId: string,
    state: AssetState,
    tx: DatabaseTransaction,
  ): Promise<void> {
    if (state.responsibleId) {
      this.checkRole(state, await this.lockMember(workspaceId, state.responsibleId, tx));
    }
    await this.checkPlaces(workspaceId, { locationId: null, tagIds: [] }, state, tx);
  }

  /** Whether a new location and new tags exist in this workspace. */
  private async checkPlaces(
    workspaceId: string,
    previous: Pick<AssetState, 'locationId' | 'tagIds'>,
    { locationId, tagIds }: AssetState,
    tx: DatabaseTransaction,
  ): Promise<void> {
    if (locationId && locationId !== previous.locationId) {
      const where = { workspaceId_id: { workspaceId, id: locationId } };
      if (!(await tx.location.findUnique({ where, select: { id: true } }))) {
        throw locationNotFound();
      }
    }
    const added = tagIds.filter((id) => !previous.tagIds.includes(id));
    if (added.length > 0) {
      const count = await tx.tag.count({ where: { workspaceId, id: { in: added } } });
      if (count < added.length) throw tagNotFound();
    }
  }

  /**
   * Call it after taking the number, whose counter keeps others from adding an asset. There are never
   * more assets than numbers, so counting is necessary only for a number above the limit. Numbers of
   * a creation that failed or assets that do not exist any more therefore never count.
   */
  private async checkLimit(
    workspaceId: string,
    inventoryNumber: number,
    tx: DatabaseTransaction,
  ): Promise<void> {
    if (inventoryNumber <= this.maxAssets) return;
    const count = await tx.asset.count({ where: { workspaceId } });
    if (count >= this.maxAssets) throw assetLimitReached(this.maxAssets);
  }

  /** Leaves rows alone that stay the same. The others go first, because places in the list are unique. */
  private async writeAddresses(
    workspaceId: string,
    assetId: string,
    previous: readonly (AssetAddress & { id: string; position: number })[],
    next: readonly AssetAddress[],
    tx: DatabaseTransaction,
  ): Promise<void> {
    const wanted = new Set(next.map(addressKey));
    const removed = previous.filter((row) => !wanted.has(addressKey(row, row.position)));
    const existing = new Set(previous.map((row) => addressKey(row, row.position)));
    const added = next.flatMap((address, position) =>
      existing.has(addressKey(address, position))
        ? []
        : [{ ...address, workspaceId, assetId, position }],
    );
    if (removed.length > 0) {
      const ids = removed.map(({ id }) => id);
      await tx.assetAddress.deleteMany({ where: { workspaceId, assetId, id: { in: ids } } });
    }
    if (added.length > 0) await tx.assetAddress.createMany({ data: added });
  }

  private async writeTags(
    workspaceId: string,
    assetId: string,
    previous: readonly string[],
    next: readonly string[],
    tx: DatabaseTransaction,
  ): Promise<void> {
    const removed = previous.filter((tagId) => !next.includes(tagId));
    const added = next.filter((tagId) => !previous.includes(tagId));
    if (removed.length > 0) {
      await tx.assetTag.deleteMany({ where: { workspaceId, assetId, tagId: { in: removed } } });
    }
    if (added.length > 0) {
      await tx.assetTag.createMany({
        data: added.map((tagId) => ({ workspaceId, assetId, tagId })),
      });
    }
  }

  private record(
    { workspaceId, userId: actorId }: WorkspaceAccess,
    assetId: string,
    events: AssetEvent[],
    tx: DatabaseTransaction,
  ): Promise<void> {
    return this.events.record(
      events.map((event) => ({ ...event, workspaceId, actorId, assetId })),
      tx,
    );
  }

  /** Only this one constraint means that the external number is taken. */
  private explain(error: unknown): unknown {
    return isUniqueViolation(error, EXTERNAL_NUMBER_INDEX) ? externalNumberTaken() : error;
  }
}
