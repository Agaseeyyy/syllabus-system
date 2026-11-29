-- SIAS RPA foundation: a faculty cache, a separate weekly sync config, and
-- course state for manual override. All changes are additive; existing courses
-- start SIAS-managed (manualOverride = false) on this clone.

ALTER TABLE "courses" ADD COLUMN "manualOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "courses" ADD COLUMN "siasSyncedAt" TIMESTAMP(3);

CREATE TABLE "sias_faculty" (
    "id" TEXT NOT NULL,
    "siasFacultyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentCode" TEXT,
    "departmentName" TEXT,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sias_faculty_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sias_faculty_siasFacultyId_key" ON "sias_faculty"("siasFacultyId");
CREATE UNIQUE INDEX "sias_faculty_userId_key" ON "sias_faculty"("userId");
CREATE INDEX "sias_faculty_code_idx" ON "sias_faculty"("code");
CREATE INDEX "sias_faculty_departmentCode_idx" ON "sias_faculty"("departmentCode");

CREATE TABLE "sias_sync_config" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "cronExpression" TEXT NOT NULL DEFAULT '0 2 * * 0',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "department" TEXT NOT NULL DEFAULT 'CCS',
    "level" TEXT NOT NULL DEFAULT 'college',
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastStats" JSONB,
    "lastFacultySyncAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sias_sync_config_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "sias_faculty"
    ADD CONSTRAINT "sias_faculty_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
