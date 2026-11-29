-- Preserve the standing course rosters before removing the term table. In the
-- generated join table A is curriculum_course.id and B is user.id (see the A/B
-- foreign keys in 0_baseline). Duplicate term rows collapse into one roster
-- link, and links a person already added are left alone.
INSERT INTO "_CurriculumCourseInstructors" ("A", "B")
SELECT DISTINCT cc.id, ta."instructorId"
FROM "teaching_assignment" ta
JOIN "curriculum_course" cc ON cc."courseId" = ta."courseId"
JOIN "curriculum" curr ON curr.id = cc."curriculumId" AND curr."programId" = ta."programId"
ON CONFLICT DO NOTHING;

DROP TABLE "teaching_assignment";

DROP TYPE IF EXISTS "TeachingAssignmentSource";
