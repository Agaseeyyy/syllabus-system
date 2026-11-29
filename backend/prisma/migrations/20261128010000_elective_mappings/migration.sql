-- Map a SIAS elective slot (for example "ELECT 1B") to the real catalog
-- course for one program and term. The sync places the mapped course; the
-- slot itself stays generic because SIAS never names the specific elective.
CREATE TABLE "elective_mapping" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "periodCode" TEXT NOT NULL,
    "siasCode" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "elective_mapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "elective_mapping_programId_periodCode_siasCode_key" ON "elective_mapping"("programId", "periodCode", "siasCode");
CREATE INDEX "elective_mapping_periodCode_idx" ON "elective_mapping"("periodCode");
CREATE INDEX "elective_mapping_courseId_idx" ON "elective_mapping"("courseId");

ALTER TABLE "elective_mapping" ADD CONSTRAINT "elective_mapping_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "elective_mapping" ADD CONSTRAINT "elective_mapping_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
