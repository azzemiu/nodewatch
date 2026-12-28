-- States that make the delivery of invitations recoverable. PostgreSQL cannot use a new value in the
-- transaction that adds it, so the next migration does.

-- AlterEnum
ALTER TYPE "InvitationDelivery" ADD VALUE 'SENDING' BEFORE 'SENT';
ALTER TYPE "InvitationDelivery" ADD VALUE 'UNKNOWN';
