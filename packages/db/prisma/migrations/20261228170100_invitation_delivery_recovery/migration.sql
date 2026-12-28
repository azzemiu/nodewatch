-- AlterTable
ALTER TABLE "WorkspaceInvitation" ADD COLUMN     "deliveryChangedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "WorkspaceInvitation_delivery_deliveryChangedAt_idx" ON "WorkspaceInvitation"("delivery", "deliveryChangedAt");

-- Until now, PENDING also meant that an email was being sent or that the process had stopped. From
-- now on it means that the email was certainly not sent, and it is sent automatically. Nobody knows
-- that about the existing rows.
UPDATE "WorkspaceInvitation" SET "delivery" = 'UNKNOWN' WHERE "delivery" = 'PENDING';
