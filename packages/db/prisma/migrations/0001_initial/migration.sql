-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MEMBER', 'VIEWER');

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('SERVICE', 'SERVER', 'COMPUTER', 'NETWORK_DEVICE');

-- CreateEnum
CREATE TYPE "Health" AS ENUM ('UNKNOWN', 'HEALTHY', 'DEGRADED', 'DOWN');

-- CreateEnum
CREATE TYPE "IncidentState" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "TaskKind" AS ENUM ('PLANNED', 'PRIMARY', 'FOLLOW_UP');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "Role" NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "Asset" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "ownerId" UUID,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateTable
CREATE TABLE "Monitor" (
    "workspaceId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "intervalSeconds" INTEGER NOT NULL DEFAULT 60,
    "timeoutMs" INTEGER NOT NULL DEFAULT 5000,
    "expectedStatus" INTEGER NOT NULL DEFAULT 200,
    "health" "Health" NOT NULL DEFAULT 'UNKNOWN',

    CONSTRAINT "Monitor_pkey" PRIMARY KEY ("workspaceId","assetId")
);

-- CreateTable
CREATE TABLE "CheckResult" (
    "workspaceId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "checkedAt" TIMESTAMPTZ(3) NOT NULL,
    "success" BOOLEAN NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "statusCode" INTEGER,
    "errorCode" TEXT,

    CONSTRAINT "CheckResult_pkey" PRIMARY KEY ("workspaceId","assetId","scheduledAt")
);

-- CreateTable
CREATE TABLE "Incident" (
    "workspaceId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "state" "IncidentState" NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "recoveredAt" TIMESTAMPTZ(3),
    "resolvedAt" TIMESTAMPTZ(3),
    "resolution" TEXT,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateTable
CREATE TABLE "Task" (
    "workspaceId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "TaskKind" NOT NULL DEFAULT 'PLANNED',
    "state" "TaskState" NOT NULL DEFAULT 'TODO',
    "dueAt" TIMESTAMPTZ(3),
    "assigneeId" UUID,
    "assetId" UUID,
    "incidentId" UUID,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("workspaceId","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Incident_workspaceId_assetId_id_key" ON "Incident"("workspaceId", "assetId", "id");

-- CreateIndex
CREATE INDEX "Task_workspaceId_state_idx" ON "Task"("workspaceId", "state");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_ownerId_fkey" FOREIGN KEY ("workspaceId", "ownerId") REFERENCES "Membership"("workspaceId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Monitor" ADD CONSTRAINT "Monitor_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CheckResult" ADD CONSTRAINT "CheckResult_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Monitor"("workspaceId", "assetId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Monitor"("workspaceId", "assetId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_workspaceId_assigneeId_fkey" FOREIGN KEY ("workspaceId", "assigneeId") REFERENCES "Membership"("workspaceId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_workspaceId_assetId_fkey" FOREIGN KEY ("workspaceId", "assetId") REFERENCES "Asset"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_workspaceId_assetId_incidentId_fkey" FOREIGN KEY ("workspaceId", "assetId", "incidentId") REFERENCES "Incident"("workspaceId", "assetId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Enforce constraints that Prisma 6 cannot express in this schema.
CREATE UNIQUE INDEX "one_active_incident" ON "Incident" ("workspaceId", "assetId")
    WHERE "state" <> 'RESOLVED';
CREATE UNIQUE INDEX "one_primary_task" ON "Task" ("workspaceId", "incidentId")
    WHERE "kind" = 'PRIMARY';
ALTER TABLE "Task" ADD CONSTRAINT "task_incident_reference" CHECK (
    ("kind" = 'PLANNED' AND "incidentId" IS NULL) OR
    ("kind" <> 'PLANNED' AND "assetId" IS NOT NULL AND "incidentId" IS NOT NULL)
);
ALTER TABLE "Monitor" ADD CONSTRAINT "monitor_settings" CHECK (
    "intervalSeconds" > 0 AND "timeoutMs" > 0 AND "timeoutMs" < "intervalSeconds"::bigint * 1000
    AND "expectedStatus" BETWEEN 100 AND 599
);
ALTER TABLE "Incident" ADD CONSTRAINT "resolution_evidence" CHECK (
    "state" <> 'RESOLVED' OR (
        "acknowledgedAt" IS NOT NULL AND "recoveredAt" IS NOT NULL AND
        "resolvedAt" IS NOT NULL AND length(btrim(coalesce("resolution", ''))) > 0
    )
);
