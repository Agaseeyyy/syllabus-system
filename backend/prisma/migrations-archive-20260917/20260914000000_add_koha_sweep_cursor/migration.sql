-- Nightly Koha catalog sweep: persisted page cursor so each scheduled run
-- scans a bounded slice of the catalog and resumes where it stopped.
ALTER TABLE "sync_config" ADD COLUMN "kohaSweepPage" INTEGER NOT NULL DEFAULT 1;
