import { z } from "zod";

export const Template = z.object({
  id: z.string().optional(),
  name: z
    .string("Name is required")
    .min(4, "Name must be at least 4 characters")
    .max(100, "Name must be less than 100 characters"),
  description: z.string().optional(),
  status: z.enum(["active", "archived", "deprecated"]).optional(),
  path: z.string("Path is required").optional(),
  originalPath: z.string().optional().nullable(),
  version: z.number().optional(),
  structure: z.json().optional(),
  lockedFields: z.json().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
});

export const Syllabus = z.object({
  academicYear: z
    .string("Academic year is required")
    .regex(/^\d{4}-\d{4}$/, "Academic year must be in the format YYYY-YYYY"),
  semester: z.enum(["1st Semester", "2nd Semester"]),
  yearLevel: z
    .number("Year level is required")
    .int("Year level must be an integer")
    .min(1)
    .max(4, "Year level must be between 1 and 4"),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: z.boolean().optional(),
  deprecated: z.boolean().optional(),
  contents: z.json("Contents must be a valid JSON object").optional(),
  selectedProgramOutcomes: z.json().optional(),

  // approval tracking
  approvedAt: z.iso.datetime().optional(),
  approvedBy: z.string().optional(),
  rejectedAt: z.iso.datetime().optional(),
  rejectedBy: z.string().optional(),
  rejectionReason: z.string().optional(),

  templateId: z.string("Template ID is required"),
  courseId: z.string("Course code is required"),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
});

export const TemplateStructureSchema = z.object({
  variables: z.array(
    z.object({
      name: z.string(),
      locked: z.boolean(),
      binding: z.string().optional(),
      source: z.unknown().optional(),
      defaultOnly: z.boolean().optional(),
      richText: z.boolean().optional(),
    }),
  ),
  loops: z.array(
    z.object({
      name: z.string(),
      binding: z.string().optional(),
      minRows: z.number().optional(),
      maxRows: z.number().optional(),
      source: z.unknown().optional(),
      defaultOnly: z.boolean().optional(),
      rendering: z
        .object({
          rowMode: z.enum(["repeat", "single"]).optional(),
          styleRowIndices: z.array(z.number()).optional(),
        })
        .optional(),
      fields: z.array(
        z.object({
          name: z.string(),
          locked: z.boolean(),
          binding: z.string().optional(),
          cellIndex: z.number().optional(),
          richText: z.boolean().optional(),
        }),
      ),
    }),
  ),
  removeBlocks: z.array(z.string()).optional(),
});

const LockedLoopItemSchema: z.ZodTypeAny = z.lazy(() =>
  z.record(
    z.string(),
    z.union([z.string(), z.array(LockedLoopItemSchema)]),
  ),
);

export const LockedFieldValueSchema = z.union([
  z.string(),
  z.array(LockedLoopItemSchema),
]);

export const LockedFieldsRecordSchema = z.record(
  z.string(),
  LockedFieldValueSchema,
);

export const TemplateConfigurationSchema = z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema,
});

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

// --- Template Analysis Schemas ---

export const DocxAnalysisSectionSchema = z.object({
  type: z.enum(["heading", "table", "paragraph"]),
  text: z.string().optional(),
  level: z.number().optional(),
  style: z.string().optional(),
  rows: z.number().optional(),
  cols: z.number().optional(),
  headerTexts: z.array(z.string()).optional(),
  cellPreview: z.array(z.array(z.string())).optional(),
  repeatable: z.boolean().optional(),
  position: z.number(),
});

export const DocxAnalysisSchema = z.object({
  sections: z.array(DocxAnalysisSectionSchema),
});

export const SuggestedVariableSchema = z.object({
  name: z.string(),
  label: z.string().optional(),
  locked: z.boolean(),
  binding: z.string().optional(),
  confidence: z.number().optional(),
  defaultOnly: z.boolean().optional(),
  source: z
    .object({
      blockId: z.string(),
      rowIndex: z.number().optional(),
      cellIndex: z.number().optional(),
      clusterIndex: z.number().optional(),
      clusterEndIndex: z.number().optional(),
    })
    .optional(),
  reason: z.string(),
});

export const SuggestedLoopFieldSchema = z.object({
  name: z.string(),
  label: z.string().optional(),
  cellIndex: z.number().optional(),
  locked: z.boolean().optional(),
  binding: z.string().optional(),
});

export const SuggestedLoopSchema = z.object({
  name: z.string(),
  label: z.string().optional(),
  source: z
    .object({
      tableBlockId: z.string().optional(),
      templateRowIndex: z.number().optional(),
      startBlockId: z.string().optional(),
      endBlockId: z.string().optional(),
      loopOver: z.enum(["row", "column", "paragraph", "content", "list"]).optional(),
    })
    .optional(),
  section: z.string().optional(),
  binding: z.string().optional(),
  defaultOnly: z.boolean().optional(),
  startRow: z.number().optional(),
  endRow: z.number().optional(),
  minRows: z.number().optional(),
  maxRows: z.number().optional(),
  fields: z.array(SuggestedLoopFieldSchema),
  reason: z.string(),
});

export const SuggestedLockedFieldSchema = z.object({
  name: z.string(),
  value: z.union([z.string(), z.array(z.record(z.string(), z.string()))]),
});

export const TemplateClassificationSchema = z.object({
  variables: z.array(SuggestedVariableSchema),
  loops: z.array(SuggestedLoopSchema),
  lockedFields: z.array(SuggestedLockedFieldSchema),
  removeBlocks: z.array(z.string()).optional(),
});

export type DocxAnalysis = z.infer<typeof DocxAnalysisSchema>;
export type TemplateClassification = z.infer<typeof TemplateClassificationSchema>;
