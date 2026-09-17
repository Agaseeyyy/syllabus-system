-- Admin-configurable book sync schedule (DB-driven, replaces env-only gating)
CREATE TABLE "sync_config" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "cronExpression" TEXT NOT NULL DEFAULT '0 3 * * *',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_config_pkey" PRIMARY KEY ("id")
);
