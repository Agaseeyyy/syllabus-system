-- One course per normalized code. lower + btrim makes the rule
-- case-insensitive and whitespace-insensitive.
CREATE UNIQUE INDEX "courses_course_code_normalized_key"
ON "courses" (lower(btrim("courseCode")));
