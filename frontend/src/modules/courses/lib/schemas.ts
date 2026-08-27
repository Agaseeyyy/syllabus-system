import { z } from "zod";

/**
 * Canonicalize a semester value from anywhere (forms, API, legacy data).
 * Legacy stored values "1st"/"2nd" map to their full labels; everything
 * else (including "Summer") passes through unchanged.
 */
export function normalizeSemesterValue(s: string): string {
  if (s === "1st") return "1st Semester";
  if (s === "2nd") return "2nd Semester";
  return s;
}

export const curriculumEntrySchema = z.object({
  curriculumId: z.string().min(1, "Select a curriculum"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: z.string().optional().nullable(),
  instructorIds: z.array(z.string()).optional(),
});

export const courseSchema = z.object({
  courseCode: z.string().min(1, "Course code is required"),
  title: z.string().min(1, "Title is required"),
  units: z.coerce.number().int().min(1, "Units must be at least 1"),
  curriculumEntries: z
    .array(curriculumEntrySchema)
    .min(1, "At least one curriculum entry is required"),
});

export const courseEntrySchema = z.object({
  courseId: z.string().min(1, "Select a course"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: z.string().optional().nullable(),
});

export const curriculumSchema = z.object({
  name: z.string().min(1, "Curriculum name is required"),
  programId: z.string().min(1, "Program is required"),
  courses: z.array(courseEntrySchema),
});

export type CourseFormValues = z.infer<typeof courseSchema>;
export type CurriculumFormValues = z.infer<typeof curriculumSchema>;

/** Payload accepted by save-course.action.ts, validated at runtime. */
export type CoursePayload = z.infer<typeof courseSchema>;

/** Payload accepted by create/update-curriculum.action.ts, validated at runtime. */
export type CurriculumPayload = z.infer<typeof curriculumSchema>;
