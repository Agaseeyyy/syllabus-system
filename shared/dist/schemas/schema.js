// schemas/course.schema.ts
import { z } from "zod";
var InstructorCourseFormSchema = z.object({
  courseCode: z.string().min(1, "Course code is required"),
  title: z.string().min(1, "Title is required"),
  units: z.coerce.number("Units must be a number").int("Units must be a whole number").min(1, "Units must be at least 1"),
  /** Plain-text catalog prerequisites (optional). */
  prerequisites: z.string().max(200, "Prerequisites must be at most 200 characters").optional(),
  courseDescription: z.string().max(1e3, "Course description must be at most 1000 characters").optional(),
  lectureHours: z.number().min(0),
  labHours: z.number().min(0),
  onlineHours: z.number().min(0)
}).refine((d) => d.lectureHours > 0 || d.labHours > 0 || d.onlineHours > 0, {
  message: "Add at least one class type with hours greater than zero",
  path: ["classes"]
});
function classesFromInstructorCourseForm(data) {
  const classes = [];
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

// schemas/syllabus.schema.ts
import { z as z2 } from "zod";
var Syllabus = z2.object({
  academicYear: z2.string().nullish().default(""),
  semester: z2.string().nullish().default("1st Semester"),
  yearLevel: z2.number().int().nullish().default(1),
  status: z2.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: z2.boolean().optional(),
  deprecated: z2.boolean().optional(),
  contents: z2.json("Contents must be a valid JSON object").optional(),
  selectedProgramOutcomes: z2.json().optional(),
  // approval tracking
  approvedAt: z2.iso.datetime().optional(),
  approvedBy: z2.string().optional(),
  rejectedAt: z2.iso.datetime().optional(),
  rejectedBy: z2.string().optional(),
  rejectionReason: z2.string().optional(),
  templateId: z2.string("Template ID is required"),
  courseId: z2.string("Course code is required"),
  curriculumId: z2.string("Curriculum ID is required"),
  creatorId: z2.string().optional(),
  createdAt: z2.iso.datetime().optional(),
  updatedAt: z2.iso.datetime().optional()
});

// schemas/template-analysis.schema.ts
import { z as z3 } from "zod";
var DocxAnalysisSectionSchema = z3.object({
  type: z3.enum(["heading", "table", "paragraph"]),
  text: z3.string().optional(),
  level: z3.number().optional(),
  style: z3.string().optional(),
  rows: z3.number().optional(),
  cols: z3.number().optional(),
  headerTexts: z3.array(z3.string()).optional(),
  cellPreview: z3.array(z3.array(z3.string())).optional(),
  repeatable: z3.boolean().optional(),
  position: z3.number()
});
var DocxAnalysisSchema = z3.object({
  sections: z3.array(DocxAnalysisSectionSchema)
});
var SuggestedVariableSchema = z3.object({
  name: z3.string(),
  label: z3.string().optional(),
  locked: z3.boolean(),
  binding: z3.string().optional(),
  confidence: z3.number().optional(),
  defaultOnly: z3.boolean().optional(),
  source: z3.object({
    blockId: z3.string(),
    rowIndex: z3.number().optional(),
    cellIndex: z3.number().optional(),
    clusterIndex: z3.number().optional(),
    clusterEndIndex: z3.number().optional()
  }).optional(),
  reason: z3.string()
});
var SuggestedLoopFieldSchema = z3.object({
  name: z3.string(),
  label: z3.string().optional(),
  cellIndex: z3.number().optional(),
  locked: z3.boolean().optional(),
  binding: z3.string().optional()
});
var SuggestedLoopSchema = z3.object({
  name: z3.string(),
  label: z3.string().optional(),
  source: z3.object({
    tableBlockId: z3.string().optional(),
    templateRowIndex: z3.number().optional()
  }).optional(),
  section: z3.string().optional(),
  binding: z3.string().optional(),
  defaultOnly: z3.boolean().optional(),
  minRows: z3.number().optional(),
  maxRows: z3.number().optional(),
  fields: z3.array(SuggestedLoopFieldSchema),
  reason: z3.string()
});
var SuggestedLockedFieldSchema = z3.object({
  name: z3.string(),
  value: z3.union([z3.string(), z3.array(z3.record(z3.string(), z3.string()))])
});
var TemplateClassificationSchema = z3.object({
  variables: z3.array(SuggestedVariableSchema),
  loops: z3.array(SuggestedLoopSchema),
  lockedFields: z3.array(SuggestedLockedFieldSchema),
  removeBlocks: z3.array(z3.string()).optional()
});

// schemas/template.schema.ts
import { z as z4 } from "zod";
var AiConfigSchema = z4.object({
  enabled: z4.boolean().optional(),
  promptHint: z4.string().optional(),
  dependsOn: z4.array(z4.string()).optional()
});
var Template = z4.object({
  id: z4.string().optional(),
  name: z4.string("Name is required").min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: z4.string().optional(),
  status: z4.enum(["active", "archived", "deprecated"]).optional(),
  path: z4.string("Path is required").optional(),
  originalPath: z4.string().optional().nullable(),
  version: z4.number().optional(),
  structure: z4.json().optional(),
  lockedFields: z4.json().optional(),
  createdAt: z4.iso.datetime().optional(),
  updatedAt: z4.iso.datetime().optional()
});
var TemplateStructureSchema = z4.object({
  variables: z4.array(
    z4.object({
      name: z4.string(),
      label: z4.string().optional(),
      locked: z4.boolean(),
      binding: z4.string().optional(),
      source: z4.unknown().optional(),
      defaultOnly: z4.boolean().optional(),
      richText: z4.boolean().optional(),
      // Sample text lifted from the template's own paragraphs/tables at
      // analysis time. Generation prompts render it so the model matches the
      // template's format for rich sections.
      exampleContent: z4.string().optional(),
      aiConfig: AiConfigSchema.optional()
    })
  ),
  loops: z4.array(
    z4.object({
      name: z4.string(),
      label: z4.string().optional(),
      binding: z4.string().optional(),
      minRows: z4.number().optional(),
      maxRows: z4.number().optional(),
      source: z4.unknown().optional(),
      defaultOnly: z4.boolean().optional(),
      rendering: z4.object({
        rowMode: z4.enum(["repeat", "single"]).optional(),
        styleRowIndices: z4.array(z4.number()).optional()
      }).optional(),
      protectedColIndices: z4.array(z4.number()).optional(),
      geometry: z4.unknown().optional(),
      // Sample rows lifted from the template's own table content at analysis
      // time. Generation prompts render them so the model matches the
      // template's per-row format for unlocked loops (locked loops carry
      // their rows in lockedFields instead).
      exampleRows: z4.array(z4.record(z4.string(), z4.string())).optional(),
      fields: z4.array(
        z4.object({
          name: z4.string(),
          label: z4.string().optional(),
          locked: z4.boolean(),
          binding: z4.string().optional(),
          cellIndex: z4.number().optional(),
          richText: z4.boolean().optional()
        })
      ),
      aiConfig: AiConfigSchema.optional()
    })
  ),
  sections: z4.array(
    z4.object({
      id: z4.string(),
      label: z4.string().optional(),
      kind: z4.string().optional(),
      aiConfig: AiConfigSchema.optional()
    })
  ).optional(),
  sectionOrder: z4.array(z4.string()).optional(),
  removeBlocks: z4.array(z4.string()).optional()
});
var LockedLoopItemSchema = z4.lazy(
  () => z4.record(
    z4.string(),
    z4.union([z4.string(), z4.array(LockedLoopItemSchema)])
  )
);
var LockedFieldValueSchema = z4.union([
  z4.string(),
  z4.array(LockedLoopItemSchema)
]);
var LockedFieldsRecordSchema = z4.record(
  z4.string(),
  LockedFieldValueSchema
);
var TemplateConfigurationSchema = z4.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema
});
export {
  AiConfigSchema,
  DocxAnalysisSchema,
  DocxAnalysisSectionSchema,
  InstructorCourseFormSchema,
  LockedFieldValueSchema,
  LockedFieldsRecordSchema,
  SuggestedLockedFieldSchema,
  SuggestedLoopFieldSchema,
  SuggestedLoopSchema,
  SuggestedVariableSchema,
  Syllabus,
  Template,
  TemplateClassificationSchema,
  TemplateConfigurationSchema,
  TemplateStructureSchema,
  classesFromInstructorCourseForm
};
