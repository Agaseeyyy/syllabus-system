-- AlterTable
ALTER TABLE "syllabus" ADD COLUMN     "choiceSelections" JSONB,
ADD COLUMN     "standardsSnapshot" JSONB;

-- AlterTable
ALTER TABLE "system_settings" ADD COLUMN     "defaultTemplateId" TEXT,
ADD COLUMN     "sharedSignatories" JSONB,
ADD COLUMN     "standardsRevision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "program_syllabus_settings" (
    "programId" TEXT NOT NULL,
    "outcomes" JSONB NOT NULL,
    "chair" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "program_syllabus_settings_pkey" PRIMARY KEY ("programId")
);

-- CreateTable
CREATE TABLE "choice_catalog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "programId" TEXT,
    "label" TEXT NOT NULL,
    "selectionMode" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "choice_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "choice_catalog_programId_idx" ON "choice_catalog"("programId");

-- CreateIndex
CREATE UNIQUE INDEX "choice_catalog_key_scopeKey_key" ON "choice_catalog"("key", "scopeKey");

-- AddForeignKey
ALTER TABLE "program_syllabus_settings" ADD CONSTRAINT "program_syllabus_settings_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choice_catalog" ADD CONSTRAINT "choice_catalog_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
