-- CreateTable
CREATE TABLE "course_outcome_catalog" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_outcome_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_outcome_catalog_courseId_idx" ON "course_outcome_catalog"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "course_outcome_catalog_programId_courseId_key" ON "course_outcome_catalog"("programId", "courseId");

-- AddForeignKey
ALTER TABLE "course_outcome_catalog" ADD CONSTRAINT "course_outcome_catalog_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_outcome_catalog" ADD CONSTRAINT "course_outcome_catalog_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
