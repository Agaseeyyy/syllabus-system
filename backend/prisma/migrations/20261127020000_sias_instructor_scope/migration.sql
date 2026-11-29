-- Persist the instructor codes discovered to teach a section in an app program
-- for one SIAS period. The weekly full sync reads this set instead of querying
-- the whole roster; discovery is a separate, on-demand step.

ALTER TABLE "sias_sync_config"
    ADD COLUMN "scopeCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "scopePeriod" TEXT,
    ADD COLUMN "scopeDiscoveredAt" TIMESTAMP(3);
