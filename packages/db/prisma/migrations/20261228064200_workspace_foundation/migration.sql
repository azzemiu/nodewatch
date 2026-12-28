-- The generated SQL was extended with checks of existing rows, CHECK constraints and triggers.
-- PostgreSQL runs this file in one transaction, so a failure leaves the database unchanged.

-- Nobody but a person can decide who owns an existing workspace. The role OWNER exists since
-- the previous migration, so it can be given to one member of each workspace before this one.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "Workspace" w
        WHERE (
            SELECT count(*) FROM "Membership" m
            WHERE m."workspaceId" = w."id" AND m."role" = 'OWNER'
        ) <> 1
    ) THEN
        RAISE EXCEPTION 'Some workspaces do not have exactly one owner. Choose one member of each and set the role to OWNER first.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM "Workspace"
        WHERE "name" <> btrim("name") OR char_length("name") NOT BETWEEN 1 AND 60
    ) THEN
        RAISE EXCEPTION 'Some workspace names are empty, longer than 60 characters or have spaces at the ends. Correct them first.';
    END IF;
END $$;

-- CreateEnum
CREATE TYPE "WorkspaceEventType" AS ENUM ('WORKSPACE_CREATED');

-- CreateEnum
CREATE TYPE "WorkspaceEventTarget" AS ENUM ('WORKSPACE');

-- AlterTable
-- The real dates of existing rows are unknown. They get the time of this migration.
ALTER TABLE "Membership" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "deletedAt" TIMESTAMPTZ(3),
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "WorkspaceEvent" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "type" "WorkspaceEventType" NOT NULL,
    "actorId" UUID NOT NULL,
    "targetType" "WorkspaceEventTarget" NOT NULL,
    "targetId" UUID NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceEvent_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateIndex
CREATE INDEX "WorkspaceEvent_workspaceId_createdAt_idx" ON "WorkspaceEvent"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "one_workspace_owner" ON "Membership"("workspaceId") WHERE ("role" = 'OWNER');

-- AddForeignKey
ALTER TABLE "WorkspaceEvent" ADD CONSTRAINT "WorkspaceEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WorkspaceEvent" ADD CONSTRAINT "WorkspaceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Enforce rules that Prisma cannot express.
ALTER TABLE "Workspace" ADD CONSTRAINT "workspace_name_valid" CHECK (
    "name" = btrim("name") AND char_length("name") BETWEEN 1 AND 60
);
ALTER TABLE "WorkspaceEvent" ADD CONSTRAINT "workspace_event_metadata_object" CHECK (
    jsonb_typeof("metadata") = 'object'
);

-- The index one_workspace_owner allows one owner at most. This trigger needs one at least. It
-- runs at the end of the transaction, so that ownership can move from one member to another.
CREATE FUNCTION "require_workspace_owner"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    checked UUID;
BEGIN
    IF TG_TABLE_NAME = 'Workspace' THEN
        checked := NEW."id";
    ELSE
        checked := OLD."workspaceId";
    END IF;
    IF EXISTS (SELECT 1 FROM "Workspace" WHERE "id" = checked) AND NOT EXISTS (
        SELECT 1 FROM "Membership" WHERE "workspaceId" = checked AND "role" = 'OWNER'
    ) THEN
        RAISE EXCEPTION 'A workspace needs an owner'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_requires_owner';
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "workspace_requires_owner"
    AFTER INSERT ON "Workspace"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "require_workspace_owner"();
CREATE CONSTRAINT TRIGGER "membership_keeps_owner"
    AFTER UPDATE OR DELETE ON "Membership"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (OLD."role" = 'OWNER') EXECUTE FUNCTION "require_workspace_owner"();

-- The history can only grow.
CREATE FUNCTION "reject_workspace_event_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Workspace events cannot be changed or deleted'
        USING ERRCODE = 'restrict_violation', CONSTRAINT = 'workspace_event_append_only';
END $$;

CREATE TRIGGER "workspace_event_append_only"
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "WorkspaceEvent"
    FOR EACH STATEMENT EXECUTE FUNCTION "reject_workspace_event_change"();
