-- Program chair assignment: admin-set program for PC and dean-staff scoping.
ALTER TABLE "program" ADD COLUMN "chairId" TEXT;
ALTER TABLE "program" ADD CONSTRAINT "program_chairId_fkey" FOREIGN KEY ("chairId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
