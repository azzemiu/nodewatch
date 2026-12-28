-- The generated SQL was extended with the triggers at the end. Existing rows are not changed.

-- AlterEnum
ALTER TYPE "WorkspaceEventTarget" ADD VALUE 'MEMBER';

-- AlterEnum
ALTER TYPE "WorkspaceEventType" ADD VALUE 'WORKSPACE_UPDATED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'WORKSPACE_DELETED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'WORKSPACE_RESTORED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'MEMBER_ROLE_CHANGED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'MEMBER_REMOVED';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'MEMBER_LEFT';
ALTER TYPE "WorkspaceEventType" ADD VALUE 'OWNERSHIP_TRANSFERRED';

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "completedById" UUID;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- The foreign keys prove that an assignee is a member, but not that the role may work. This
-- trigger does. FOR SHARE waits for a change of the role that is not committed yet, and makes
-- such a change wait for this transaction. An unknown member is left to the foreign key.
CREATE FUNCTION "require_working_member"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    member UUID := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
    member_role "Role";
BEGIN
    -- Locking the member for an unchanged value could cause deadlocks with a removal.
    IF TG_OP = 'UPDATE' AND member = (to_jsonb(OLD) ->> TG_ARGV[0])::uuid THEN
        RETURN NEW;
    END IF;
    SELECT "role" INTO member_role FROM "Membership"
        WHERE "workspaceId" = NEW."workspaceId" AND "userId" = member FOR SHARE;
    IF member_role = 'VIEWER' THEN
        RAISE EXCEPTION 'A viewer cannot receive work'
            USING ERRCODE = 'check_violation', CONSTRAINT = TG_NAME;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER "task_assignee_can_work"
    BEFORE INSERT OR UPDATE OF "assigneeId" ON "Task"
    FOR EACH ROW WHEN (NEW."assigneeId" IS NOT NULL)
    EXECUTE FUNCTION "require_working_member"('assigneeId');
CREATE TRIGGER "asset_owner_can_work"
    BEFORE INSERT OR UPDATE OF "ownerId" ON "Asset"
    FOR EACH ROW WHEN (NEW."ownerId" IS NOT NULL)
    EXECUTE FUNCTION "require_working_member"('ownerId');
