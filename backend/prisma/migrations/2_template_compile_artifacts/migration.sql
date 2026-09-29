-- Compile artifacts for the tokenized-template pipeline (additive, nullable).
-- Export refuses to run when sourceHash/compileMeta no longer match the stored
-- template: a stale compiled.docx must be recompiled, never silently used.
ALTER TABLE "template" ADD COLUMN IF NOT EXISTS "compiledPath" TEXT;
ALTER TABLE "template" ADD COLUMN IF NOT EXISTS "sourceHash" TEXT;
ALTER TABLE "template" ADD COLUMN IF NOT EXISTS "compileMeta" JSONB;
