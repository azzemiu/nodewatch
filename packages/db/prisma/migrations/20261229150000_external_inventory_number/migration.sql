-- The number that an organization has given to an asset itself, for example on a sticker. It is
-- independent of "inventoryNumber". Existing assets have none, because nobody has recorded one.

-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "externalInventoryKey" TEXT,
ADD COLUMN     "externalInventoryNumber" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Asset_workspaceId_externalInventoryKey_key" ON "Asset"("workspaceId", "externalInventoryKey");

-- Both are empty, or both have a value: a number without its key could exist twice. An assignment of
-- NULL to only one of them must not pass, so the check never compares with NULL.
ALTER TABLE "Asset" ADD CONSTRAINT "asset_external_number_valid" CHECK (
    ("externalInventoryNumber" IS NULL AND "externalInventoryKey" IS NULL)
    OR (
        "externalInventoryNumber" IS NOT NULL AND "externalInventoryKey" IS NOT NULL
        AND "externalInventoryNumber" = btrim("externalInventoryNumber")
        AND char_length("externalInventoryNumber") BETWEEN 1 AND 100
        AND "externalInventoryNumber" !~ '[[:cntrl:]]'
        AND "externalInventoryKey" = lower(btrim("externalInventoryKey"))
        AND "externalInventoryKey" <> ''
    )
);
