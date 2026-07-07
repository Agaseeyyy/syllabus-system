import { z } from "zod";

/** Form payload for instructor course create/edit (server parses FormData into this shape). */
export const InstructorCourseFormSchema = z
  .object({
    courseCode: z.string().min(1, "Course code is required"),
    title: z.string().min(1, "Title is required"),
    units: z.coerce
      .number("Units must be a number")
      .int("Units must be a whole number")
      .min(1, "Units must be at least 1"),
    programId: z.string().min(1, "Program is required"),
    /** Plain-text catalog prerequisites (optional). */
    prerequisites: z
      .string()
      .max(200, "Prerequisites must be at most 200 characters")
      .optional(),
    courseDescription: z
      .string()
      .max(1000, "Course description must be at most 1000 characters")
      .optional(),
    lectureHours: z.number().min(0),
    labHours: z.number().min(0),
    onlineHours: z.number().min(0),
  })
  .refine((d) => d.lectureHours > 0 || d.labHours > 0 || d.onlineHours > 0, {
    message: "Add at least one class type with hours greater than zero",
    path: ["classes"],
  });

export type InstructorCourseFormValues = z.infer<
  typeof InstructorCourseFormSchema
>;

export function classesFromInstructorCourseForm(
  data: InstructorCourseFormValues,
) {
  const classes: { type: string; hours: number }[] = [];
  if (data.lectureHours > 0) {
    classes.push({ type: "LECTURE", hours: data.lectureHours });
  }
  if (data.labHours > 0) {
    classes.push({ type: "LAB", hours: data.labHours });
  }
  if (data.onlineHours > 0) {
    classes.push({ type: "ONLINE", hours: data.onlineHours });
  }
  return classes;
}
