-- Add semester and termWeeks to system_settings
ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "semester" TEXT NOT NULL DEFAULT '1st Semester';
ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "termWeeks" INTEGER NOT NULL DEFAULT 18;
