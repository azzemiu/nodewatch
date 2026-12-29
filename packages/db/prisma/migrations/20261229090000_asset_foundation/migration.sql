-- The generated SQL was changed by hand: it would have removed the column "kind" with its content.
-- PostgreSQL runs this file in one transaction, so a failure leaves the database unchanged.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "Asset"
        WHERE "name" <> btrim("name") OR char_length("name") NOT BETWEEN 1 AND 120
            OR "name" ~ '[[:cntrl:]]'
    ) THEN
        RAISE EXCEPTION 'Some asset names are empty, longer than 120 characters, have spaces at the ends or contain control characters. Correct them first.';
    END IF;
END $$;

-- CreateEnum
CREATE TYPE "AssetType" AS ENUM ('SERVER', 'DESKTOP', 'LAPTOP', 'ROUTER', 'SWITCH', 'FIREWALL', 'ACCESS_POINT', 'PRINTER', 'CAMERA', 'STORAGE', 'UPS', 'OTHER_HARDWARE', 'VIRTUAL_MACHINE', 'CONTAINER', 'KUBERNETES_CLUSTER', 'CLOUD_INSTANCE', 'OTHER_VIRTUAL', 'WEBSITE', 'API', 'DATABASE', 'APPLICATION', 'DNS', 'MAIL', 'WORKER', 'OTHER_SERVICE');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "AssetCriticality" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "AssetEnvironment" AS ENUM ('PRODUCTION', 'STAGING', 'DEVELOPMENT', 'TESTING', 'OTHER');

-- CreateEnum
CREATE TYPE "AddressKind" AS ENUM ('HOSTNAME', 'IP', 'MAC', 'URL');

-- CreateEnum
CREATE TYPE "RelationshipType" AS ENUM ('DEPENDS_ON', 'RUNS_ON', 'PART_OF', 'CONNECTED_TO');

-- AlterEnum
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_CREATED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_UPDATED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_RESPONSIBLE_CHANGED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_STATUS_CHANGED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_CRITICALITY_CHANGED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_LOCATION_CHANGED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_ARCHIVED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'ASSET_RESTORED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'RELATIONSHIP_ADDED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'RELATIONSHIP_REMOVED';

-- AlterEnum
ALTER TYPE "WorkspaceEventTarget" ADD VALUE 'ASSET';

-- AlterTable
-- "kind" becomes "type". COMPUTER could be a desktop or a laptop, and NETWORK_DEVICE a router or a
-- switch. Nobody knows, so they get the general type, which a person can correct.
ALTER TABLE "Asset" RENAME COLUMN "kind" TO "type";
ALTER TABLE "Asset" ALTER COLUMN "type" TYPE "AssetType" USING (
    CASE "type"::text
        WHEN 'SERVER' THEN 'SERVER'
        WHEN 'SERVICE' THEN 'OTHER_SERVICE'
        WHEN 'COMPUTER' THEN 'OTHER_HARDWARE'
        WHEN 'NETWORK_DEVICE' THEN 'OTHER_HARDWARE'
    END::"AssetType"
);
DROP TYPE "AssetKind";

-- The real dates and the authors of existing rows are unknown. They get the time of this migration
-- and no author.
ALTER TABLE "Asset" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3),
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "criticality" "AssetCriticality" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "description" TEXT,
ADD COLUMN     "environment" "AssetEnvironment",
ADD COLUMN     "inventoryNumber" INTEGER,
ADD COLUMN     "locationId" UUID,
ADD COLUMN     "manufacturer" TEXT,
ADD COLUMN     "model" TEXT,
ADD COLUMN     "serialNumber" TEXT,
ADD COLUMN     "specs" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "specsVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "statusChangedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "WorkspaceCounter" (
    "workspaceId" UUID NOT NULL,
    "lastInventoryNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WorkspaceCounter_pkey" PRIMARY KEY ("workspaceId")
);

-- Existing assets get numbers in the order of their names.
UPDATE "Asset" a SET "inventoryNumber" = numbered."number"
FROM (
    SELECT "workspaceId", "id",
        row_number() OVER (PARTITION BY "workspaceId" ORDER BY "name", "id") AS "number"
    FROM "Asset"
) numbered
WHERE a."workspaceId" = numbered."workspaceId" AND a."id" = numbered."id";
INSERT INTO "WorkspaceCounter" ("workspaceId", "lastInventoryNumber")
    SELECT "workspaceId", max("inventoryNumber") FROM "Asset" GROUP BY "workspaceId";
ALTER TABLE "Asset" ALTER COLUMN "inventoryNumber" SET NOT NULL;

-- CreateTable
CREATE TABLE "AssetAddress" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "kind" "AddressKind" NOT NULL,
    "value" TEXT NOT NULL,
    "port" INTEGER,
    "label" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "AssetAddress_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateTable
CREATE TABLE "Location" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "parentId" UUID,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateTable
CREATE TABLE "AssetTag" (
    "workspaceId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "AssetTag_pkey" PRIMARY KEY ("workspaceId","assetId","tagId")
);

-- CreateTable
CREATE TABLE "AssetRelationship" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "type" "RelationshipType" NOT NULL,
    "sourceId" UUID NOT NULL,
    "targetId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetRelationship_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetAddress_workspaceId_assetId_position_key" ON "AssetAddress"("workspaceId", "assetId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "AssetAddress_workspaceId_assetId_value_port_key" ON "AssetAddress"("workspaceId", "assetId", "value", "port");

-- CreateIndex
CREATE UNIQUE INDEX "one_address_without_port" ON "AssetAddress"("workspaceId", "assetId", "value") WHERE ("port" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Location_workspaceId_parentId_nameKey_key" ON "Location"("workspaceId", "parentId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "one_root_location_name" ON "Location"("workspaceId", "nameKey") WHERE ("parentId" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Tag_workspaceId_nameKey_key" ON "Tag"("workspaceId", "nameKey");

-- CreateIndex
CREATE INDEX "AssetTag_workspaceId_tagId_assetId_idx" ON "AssetTag"("workspaceId", "tagId", "assetId");

-- CreateIndex
CREATE INDEX "AssetRelationship_workspaceId_targetId_type_idx" ON "AssetRelationship"("workspaceId", "targetId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "AssetRelationship_workspaceId_sourceId_type_targetId_key" ON "AssetRelationship"("workspaceId", "sourceId", "type", "targetId");

-- CreateIndex
CREATE INDEX "WorkspaceEvent_workspaceId_targetType_targetId_createdAt_id_idx" ON "WorkspaceEvent"("workspaceId", "targetType", "targetId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Asset_workspaceId_name_id_idx" ON "Asset"("workspaceId", "name", "id");

-- CreateIndex
CREATE INDEX "Asset_workspaceId_updatedAt_id_idx" ON "Asset"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "Asset_workspaceId_ownerId_idx" ON "Asset"("workspaceId", "ownerId");

-- CreateIndex
CREATE INDEX "Asset_workspaceId_locationId_idx" ON "Asset"("workspaceId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_workspaceId_inventoryNumber_key" ON "Asset"("workspaceId", "inventoryNumber");

-- AddForeignKey
ALTER TABLE "WorkspaceCounter" ADD CONSTRAINT "WorkspaceCounter_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_locationId_fkey" FOREIGN KEY ("workspaceId", "locationId") REFERENCES "Location"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetAddress" ADD CONSTRAINT "AssetAddress_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_workspaceId_parentId_fkey" FOREIGN KEY ("workspaceId", "parentId") REFERENCES "Location"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetTag" ADD CONSTRAINT "AssetTag_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetTag" ADD CONSTRAINT "AssetTag_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "Tag"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetRelationship" ADD CONSTRAINT "AssetRelationship_workspaceId_sourceId_fkey" FOREIGN KEY ("workspaceId", "sourceId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetRelationship" ADD CONSTRAINT "AssetRelationship_workspaceId_targetId_fkey" FOREIGN KEY ("workspaceId", "targetId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AssetRelationship" ADD CONSTRAINT "AssetRelationship_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Enforce rules that Prisma cannot express.
ALTER TABLE "WorkspaceCounter" ADD CONSTRAINT "workspace_counter_valid" CHECK (
    "lastInventoryNumber" >= 0
);
ALTER TABLE "Asset" ADD CONSTRAINT "asset_counts_valid" CHECK (
    "inventoryNumber" > 0 AND "version" > 0 AND "specsVersion" > 0
);
ALTER TABLE "Asset" ADD CONSTRAINT "asset_name_valid" CHECK (
    "name" = btrim("name") AND char_length("name") BETWEEN 1 AND 120 AND "name" !~ '[[:cntrl:]]'
);
-- An empty value is always NULL, so that nobody has to look for two kinds of "nothing".
ALTER TABLE "Asset" ADD CONSTRAINT "asset_texts_valid" CHECK (
    ("description" IS NULL OR ("description" = btrim("description") AND char_length("description") BETWEEN 1 AND 2000))
    AND ("manufacturer" IS NULL OR ("manufacturer" = btrim("manufacturer") AND char_length("manufacturer") BETWEEN 1 AND 100))
    AND ("model" IS NULL OR ("model" = btrim("model") AND char_length("model") BETWEEN 1 AND 100))
    AND ("serialNumber" IS NULL OR ("serialNumber" = btrim("serialNumber") AND char_length("serialNumber") BETWEEN 1 AND 100))
);
ALTER TABLE "Asset" ADD CONSTRAINT "asset_specs_valid" CHECK (
    jsonb_typeof("specs") = 'object' AND octet_length("specs"::text) <= 8192
);
-- One spelling for each address, or the search and the check for duplicates would miss some. The
-- part before the path of a URL must not contain "@", because that is where passwords are.
ALTER TABLE "AssetAddress" ADD CONSTRAINT "asset_address_valid" CHECK (
    CASE "kind"
        WHEN 'IP' THEN CASE WHEN pg_input_is_valid("value", 'inet') THEN "value" = host("value"::inet) ELSE false END
        WHEN 'MAC' THEN CASE WHEN pg_input_is_valid("value", 'macaddr') THEN "value" = ("value"::macaddr)::text ELSE false END
        WHEN 'HOSTNAME' THEN char_length("value") <= 253
            AND "value" ~ '^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?([.][a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*$'
        WHEN 'URL' THEN octet_length("value") <= 2000 AND "value" ~ '^https?://[^/?#@[:space:]]+/[^[:space:]]*$'
    END
);
-- With the unique index for positions, an asset has 20 addresses at most and one primary address.
ALTER TABLE "AssetAddress" ADD CONSTRAINT "asset_address_details_valid" CHECK (
    "position" BETWEEN 0 AND 19
    AND ("port" IS NULL OR ("kind" IN ('HOSTNAME', 'IP') AND "port" BETWEEN 1 AND 65535))
    AND ("label" IS NULL OR ("label" = btrim("label") AND char_length("label") BETWEEN 1 AND 60))
);
ALTER TABLE "Location" ADD CONSTRAINT "location_name_valid" CHECK (
    "name" = btrim("name") AND char_length("name") BETWEEN 1 AND 80 AND "name" !~ '[[:cntrl:]]'
    AND "nameKey" = lower(btrim("nameKey")) AND "nameKey" <> ''
);
ALTER TABLE "Tag" ADD CONSTRAINT "tag_name_valid" CHECK (
    "name" = btrim("name") AND char_length("name") BETWEEN 1 AND 40 AND "name" !~ '[[:cntrl:]]'
    AND "nameKey" = lower(btrim("nameKey")) AND "nameKey" <> ''
);
ALTER TABLE "AssetRelationship" ADD CONSTRAINT "asset_relationship_valid" CHECK (
    "sourceId" <> "targetId" AND ("type" <> 'CONNECTED_TO' OR "sourceId" < "targetId")
);

-- A number stays with its asset and always comes from the counter. Otherwise the counter would
-- reach a number later that is already taken, and nobody could create an asset any more.
CREATE FUNCTION "keep_asset_number"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW."workspaceId" = OLD."workspaceId" AND NEW."inventoryNumber" = OLD."inventoryNumber" THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'The inventory number of an asset cannot change'
            USING ERRCODE = 'check_violation', CONSTRAINT = TG_NAME;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM "WorkspaceCounter"
        WHERE "workspaceId" = NEW."workspaceId" AND "lastInventoryNumber" >= NEW."inventoryNumber"
    ) THEN
        RAISE EXCEPTION 'The inventory number was not reserved with the counter of the workspace'
            USING ERRCODE = 'check_violation', CONSTRAINT = TG_NAME;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER "asset_number_stable"
    BEFORE INSERT OR UPDATE OF "workspaceId", "inventoryNumber" ON "Asset"
    FOR EACH ROW EXECUTE FUNCTION "keep_asset_number"();

CREATE FUNCTION "reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '%', TG_ARGV[0] USING ERRCODE = 'check_violation', CONSTRAINT = TG_NAME;
END $$;

CREATE TRIGGER "workspace_counter_only_grows"
    BEFORE UPDATE ON "WorkspaceCounter"
    FOR EACH ROW WHEN (
        NEW."lastInventoryNumber" < OLD."lastInventoryNumber" OR NEW."workspaceId" <> OLD."workspaceId"
    )
    EXECUTE FUNCTION "reject_change"('The counter of a workspace can only grow');
CREATE TRIGGER "workspace_counter_stays"
    BEFORE DELETE ON "WorkspaceCounter"
    FOR EACH ROW EXECUTE FUNCTION "reject_change"('The counter of a workspace cannot be deleted');

-- A forgotten increment would let two people overwrite each other without a message.
CREATE TRIGGER "asset_version_counts"
    BEFORE UPDATE ON "Asset"
    FOR EACH ROW WHEN (NEW."version" <> OLD."version" + 1)
    EXECUTE FUNCTION "reject_change"('Every change of an asset must add 1 to its version');

-- The next two read other rows, so they need a lock: two changes at the same time could each be
-- fine alone and form a circle together. Every statement of a trigger sees what was committed before
-- it started, which is true for the isolation level READ COMMITTED. The lock ends with the transaction.
CREATE FUNCTION "lock_workspace_structure"(workspace UUID) RETURNS void LANGUAGE sql AS $$
    SELECT pg_advisory_xact_lock(hashtextextended('nodewatch:structure:' || workspace::text, 0));
$$;

CREATE FUNCTION "check_location_tree"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    max_levels INT := TG_ARGV[0]::int;
    levels_above INT;
    levels_below INT;
    has_cycle BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."parentId" = OLD."parentId" THEN
        RETURN NEW;
    END IF;
    PERFORM "lock_workspace_structure"(NEW."workspaceId");
    WITH RECURSIVE above("id", "parentId", "level") AS (
        SELECT l."id", l."parentId", 1 FROM "Location" l
            WHERE l."workspaceId" = NEW."workspaceId" AND l."id" = NEW."parentId"
        UNION ALL
        SELECT l."id", l."parentId", a."level" + 1 FROM above a
            JOIN "Location" l ON l."workspaceId" = NEW."workspaceId" AND l."id" = a."parentId"
            WHERE a."level" <= max_levels
    )
    SELECT coalesce(max("level"), 0), coalesce(bool_or("id" = NEW."id"), false)
        INTO levels_above, has_cycle FROM above;
    -- A foreign key accepts a row that refers to itself.
    IF has_cycle OR NEW."parentId" = NEW."id" THEN
        RAISE EXCEPTION 'A location cannot be inside of itself'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'location_no_cycle';
    END IF;
    WITH RECURSIVE below("id", "level") AS (
        SELECT NEW."id", 0
        UNION ALL
        SELECT l."id", b."level" + 1 FROM below b
            JOIN "Location" l ON l."workspaceId" = NEW."workspaceId" AND l."parentId" = b."id"
            WHERE b."level" <= max_levels
    )
    SELECT max("level") INTO levels_below FROM below;
    IF levels_above + 1 + levels_below > max_levels THEN
        RAISE EXCEPTION 'Locations can have % levels at most', max_levels
            USING ERRCODE = 'check_violation', CONSTRAINT = 'location_max_depth';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER "location_tree_valid"
    BEFORE INSERT OR UPDATE OF "parentId" ON "Location"
    FOR EACH ROW WHEN (NEW."parentId" IS NOT NULL)
    EXECUTE FUNCTION "check_location_tree"('6');

-- Two services may need each other, and networks form rings. Nothing can run on itself or be a part
-- of itself, though, not even through others.
CREATE FUNCTION "reject_relationship_cycle"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM "lock_workspace_structure"(NEW."workspaceId");
    IF EXISTS (
        WITH RECURSIVE reached("id") AS (
            SELECT NEW."targetId"
            UNION
            SELECT r."targetId" FROM reached
                JOIN "AssetRelationship" r ON r."workspaceId" = NEW."workspaceId"
                    AND r."sourceId" = reached."id" AND r."type" = NEW."type" AND r."id" <> NEW."id"
        )
        SELECT 1 FROM reached WHERE "id" = NEW."sourceId"
    ) THEN
        RAISE EXCEPTION 'The relationship would form a circle'
            USING ERRCODE = 'check_violation', CONSTRAINT = TG_NAME;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER "asset_relationship_no_cycle"
    BEFORE INSERT OR UPDATE ON "AssetRelationship"
    FOR EACH ROW WHEN (NEW."type" IN ('RUNS_ON', 'PART_OF'))
    EXECUTE FUNCTION "reject_relationship_cycle"();
