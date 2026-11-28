-- Signatory identity fields: post-nominal credentials are appended to the
-- name, while the existing title column carries the position/rank. The
-- completion timestamp drives the first-sign-in profile prompt.
ALTER TABLE "user" ADD COLUMN "credentials" TEXT;
ALTER TABLE "user" ADD COLUMN "profileCompletedAt" TIMESTAMP(3);
