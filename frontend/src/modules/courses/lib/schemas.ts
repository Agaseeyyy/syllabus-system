import { z } from "zod";

import { parseCodeList, serializeCodeList } from "@/modules/courses/utils/code-list";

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

/**
 * Prerequisite/co-requisite course-code lists: forms edit arrays, the API
 * stores comma-separated strings, so parsing is lenient and serialization
 * happens once at the submit boundary via the serializers below.
 */
const codeListField = z.custom<unknown>().transform((v) => parseCodeList(v));

const programEntrySchema = z.object({
  programId: z.string().min(1, "Select a program"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: codeListField,
  corequisites: codeListField,
  instructorIds: z.array(z.string()).optional(),
});

// Contact hours are optional per component: a blank number input yields "",
// which must read as "not provided" (0 would create a bogus class row).
const hoursField = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.coerce.number().int().min(0).max(2000).optional(),
);

export const courseSchema = z.object({
  courseCode: z.string().min(1, "Course code is required"),
  title: z.string().min(1, "Title is required"),
  units: z.coerce.number().int().min(1, "Units must be at least 1"),
  lectureHours: hoursField,
  labHours: hoursField,
  // A catalog-only course belongs to the program but is not placed in the
  // current load. Placements are still required by the form to choose the
  // program; the backend ignores their year/semester when this is true.
  catalogOnly: z.boolean().optional().default(false),
  programEntries: z
    .array(programEntrySchema)
    .min(1, "At least one program entry is required"),
});

const courseEntrySchema = z.object({
  courseId: z.string().min(1, "Select a course"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: codeListField,
  corequisites: codeListField,
});

export const programPlanSchema = z.object({
  name: z.string().min(1, "Program name is required"),
  programId: z.string().min(1, "Program is required"),
  courses: z.array(courseEntrySchema),
});

export type CourseFormValues = z.infer<typeof courseSchema>;
export type ProgramPlanFormValues = z.infer<typeof programPlanSchema>;

/** Payload accepted by save-course.action.ts, validated at runtime. */
export type CoursePayload = z.infer<typeof courseSchema>;

/** Payload accepted by create/update-program-plan.action.ts, validated at runtime. */
export type ProgramPlanPayload = z.infer<typeof programPlanSchema>;

/** Convert a form entry's code arrays to the CSV strings the API stores. */
function serializeEntryCodes<T extends { prerequisites: string[]; corequisites: string[] }>(
  entry: T,
) {
  return {
    ...entry,
    prerequisites: serializeCodeList(entry.prerequisites),
    corequisites: serializeCodeList(entry.corequisites),
  };
}

/** Course form values -> wire payload for save-course.action.ts. */
export function serializeCoursePayload(values: CoursePayload) {
  const { lectureHours, labHours, ...rest } = values;
  const classes: { type: string; hours: number }[] = [];
  if (lectureHours != null) classes.push({ type: "LECTURE", hours: lectureHours });
  if (labHours != null) classes.push({ type: "LAB", hours: labHours });
  return {
    ...rest,
    // Omit when empty: the update endpoint rejects an explicit empty array,
    // and a create with no hours should leave class components unset.
    ...(classes.length > 0 ? { classes } : {}),
    programEntries: rest.programEntries.map(serializeEntryCodes),
  };
}

/** Program plan form values -> wire payload for update-program-plan action. */
export function serializeProgramPlanPayload(values: ProgramPlanPayload) {
  return {
    ...values,
    courses: values.courses.map(serializeEntryCodes),
  };
}
