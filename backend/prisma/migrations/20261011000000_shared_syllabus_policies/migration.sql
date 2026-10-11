ALTER TABLE "system_settings"
  ADD COLUMN "gradingProfiles" JSONB NOT NULL DEFAULT '{"LAB":{"classStanding":40,"examination":30,"project":30},"NON_LAB":{"classStanding":50,"examination":30,"project":20}}',
  ADD COLUMN "requirementSchedules" JSONB NOT NULL DEFAULT '[]';
