-- The generated SQL was extended with the CHECK constraints at the end. Existing rows are not changed.

-- CreateEnum
CREATE TYPE "InvitationDelivery" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterEnum
ALTER TYPE "WorkspaceEventTarget" ADD VALUE 'INVITATION';

-- AlterEnum
ALTER TYPE "WorkspaceEventType" ADD VALUE 'MEMBER_JOINED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'INVITATION_CREATED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'INVITATION_RESENT';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'INVITATION_REVOKED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'INVITATION_ACCEPTED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'INVITATION_DECLINED';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailConfirmedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "WorkspaceInvitation" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenDigest" TEXT NOT NULL,
    "invitedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "delivery" "InvitationDelivery" NOT NULL DEFAULT 'PENDING',
    "acceptedAt" TIMESTAMPTZ(3),
    "declinedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "WorkspaceInvitation_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceInvitation_tokenDigest_key" ON "WorkspaceInvitation"("tokenDigest");

-- CreateIndex
CREATE INDEX "WorkspaceInvitation_email_idx" ON "WorkspaceInvitation"("email");

-- CreateIndex
CREATE UNIQUE INDEX "one_open_invitation" ON "WorkspaceInvitation"("workspaceId", "email") WHERE ("acceptedAt" IS NULL AND "declinedAt" IS NULL AND "revokedAt" IS NULL);

-- AddForeignKey
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "WorkspaceInvitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "WorkspaceInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Enforce rules that Prisma cannot express.
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "invitation_email_normalized" CHECK (
    "email" = lower(btrim("email"))
);
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "invitation_never_owner" CHECK ("role" <> 'OWNER');
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "invitation_one_outcome" CHECK (
    num_nonnulls("acceptedAt", "declinedAt", "revokedAt") <= 1
);
ALTER TABLE "WorkspaceInvitation" ADD CONSTRAINT "invitation_expires_later" CHECK ("expiresAt" > "lastSentAt");
