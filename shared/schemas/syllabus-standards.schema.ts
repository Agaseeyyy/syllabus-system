import { z } from "zod";

export const FieldValueSourceSchema = z.enum([
  "template",
  "program",
  "course",
  "grading",
  "calendar",
  "choice",
  "user",
]);

const catalogId = z.string().trim().min(1).max(100);
const catalogText = z.string().trim().min(1).max(10000);

export const ProgramIndicatorSchema = z.object({
  id: catalogId,
  code: z.string().trim().min(1).max(50),
  text: catalogText,
});

export const ProgramOutcomeCatalogSchema = z
  .array(
    z.object({
      id: catalogId,
      code: z.string().trim().min(1).max(50),
      text: catalogText,
      indicators: z.array(ProgramIndicatorSchema).min(1).max(100),
    }),
  )
  .max(100)
  .superRefine((outcomes, ctx) => {
    const ids = new Set<string>();
    const codes = new Set<string>();
    for (const outcome of outcomes) {
      if (ids.has(outcome.id) || codes.has(outcome.code.toLowerCase())) {
        ctx.addIssue({ code: "custom", message: "Outcome IDs and codes must be unique." });
      }
      ids.add(outcome.id);
      codes.add(outcome.code.toLowerCase());
      for (const indicator of outcome.indicators) {
        if (ids.has(indicator.id)) {
          ctx.addIssue({ code: "custom", message: "Indicator IDs must be unique." });
        }
        ids.add(indicator.id);
      }
    }
  });

export const SignatorySchema = z.object({
  name: z.string().trim().max(200),
  designation: z.string().trim().max(200),
  userId: catalogId.optional(),
});

export const ProgramSyllabusSettingsInputSchema = z.object({
  revision: z.number().int().nonnegative(),
  outcomes: ProgramOutcomeCatalogSchema,
  chair: SignatorySchema,
});

export const ChoiceCatalogInputSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/)
    .max(100),
  programId: catalogId.nullable().optional(),
  label: z.string().trim().min(1).max(200),
  selectionMode: z.enum(["single", "multiple"]),
  options: z
    .array(
      z.object({
        id: catalogId,
        label: z.string().trim().min(1).max(1000),
        archived: z.boolean().optional(),
      }),
    )
    .max(500)
    .refine(
      (options) => new Set(options.map((o) => o.id)).size === options.length,
      "Option IDs must be unique.",
    ),
  revision: z.number().int().nonnegative(),
  archived: z.boolean().optional(),
});

export const ChoiceSelectionsSchema = z.record(z.string(), z.array(catalogId).max(500));

export const CourseOutcomeItemSchema = z.object({
  id: catalogId,
  code: z.string().trim().min(1).max(50),
  text: catalogText,
});

export const CourseOutcomeCatalogItemsSchema = z
  .array(CourseOutcomeItemSchema)
  .max(50)
  .superRefine((items, ctx) => {
    if (new Set(items.map((item) => item.id)).size !== items.length) {
      ctx.addIssue({ code: "custom", message: "Outcome IDs must be unique." });
    }
    if (new Set(items.map((item) => item.code.toLowerCase())).size !== items.length) {
      ctx.addIssue({ code: "custom", message: "Outcome codes must be unique." });
    }
  });

export const CourseOutcomeCatalogInputSchema = z.object({
  programId: catalogId,
  courseId: catalogId,
  items: CourseOutcomeCatalogItemsSchema,
  revision: z.number().int().nonnegative(),
});

export type ProgramSyllabusSettingsInput = z.infer<typeof ProgramSyllabusSettingsInputSchema>;
export type ChoiceCatalogInput = z.infer<typeof ChoiceCatalogInputSchema>;
export type CourseOutcomeCatalogInput = z.infer<typeof CourseOutcomeCatalogInputSchema>;
export type FieldValueSource = z.infer<typeof FieldValueSourceSchema>;

const GradingProfileSchema = z
  .object({
    classStanding: z.number().min(0).max(100),
    examination: z.number().min(0).max(100),
    project: z.number().min(0).max(100),
  })
  .refine(
    (profile) =>
      Math.abs(profile.classStanding + profile.examination + profile.project - 100) < 0.000001,
    "Each grading profile must total 100%.",
  );

export const GradingProfilesSchema = z.object({
  LAB: GradingProfileSchema,
  NON_LAB: GradingProfileSchema,
});
export const RequirementSchedulesSchema = z
  .array(
    z.object({
      academicYear: z
        .string()
        .regex(/^\d{4}-\d{4}$/)
        .refine(
          (year) => Number(year.slice(5)) === Number(year.slice(0, 4)) + 1,
          "Academic year must contain consecutive years.",
        )
        .optional(),
      semester: z.string().trim().min(1).max(100),
      periods: z
        .array(
          z.object({
            id: z.enum(["midterm", "final"]),
            label: z.string().trim().min(1).max(100),
            timeframe: z.string().trim().min(1).max(200),
          }),
        )
        .length(2)
        .refine(
          (periods) => new Set(periods.map((period) => period.id)).size === 2,
          "Configure Midterm and Final Term once each.",
        ),
    }),
  )
  .max(100)
  .refine(
    (schedules) =>
      new Set(
        schedules.map((schedule) => `${schedule.academicYear ?? "shared"}:${schedule.semester}`),
      ).size === schedules.length,
    "Use one shared schedule per semester or one legacy schedule per academic year and semester.",
  );

export const SharedSyllabusPoliciesSchema = z.object({
  gradingProfiles: GradingProfilesSchema.optional(),
  requirementSchedules: RequirementSchedulesSchema.optional(),
  standardsRevision: z.number().int().nonnegative(),
});
export type GradingProfiles = z.infer<typeof GradingProfilesSchema>;
export type RequirementSchedules = z.infer<typeof RequirementSchedulesSchema>;
