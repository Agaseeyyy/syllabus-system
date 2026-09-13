"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// schemas/schema.ts
var schema_exports = {};
__export(schema_exports, {
  AiConfigSchema: () => AiConfigSchema,
  DocxAnalysisSchema: () => DocxAnalysisSchema,
  DocxAnalysisSectionSchema: () => DocxAnalysisSectionSchema,
  InstructorCourseFormSchema: () => InstructorCourseFormSchema,
  LockedFieldValueSchema: () => LockedFieldValueSchema,
  LockedFieldsRecordSchema: () => LockedFieldsRecordSchema,
  SuggestedLockedFieldSchema: () => SuggestedLockedFieldSchema,
  SuggestedLoopFieldSchema: () => SuggestedLoopFieldSchema,
  SuggestedLoopSchema: () => SuggestedLoopSchema,
  SuggestedVariableSchema: () => SuggestedVariableSchema,
  Syllabus: () => Syllabus,
  Template: () => Template,
  TemplateClassificationSchema: () => TemplateClassificationSchema,
  TemplateConfigurationSchema: () => TemplateConfigurationSchema,
  TemplateStructureSchema: () => TemplateStructureSchema,
  classesFromInstructorCourseForm: () => classesFromInstructorCourseForm
});
module.exports = __toCommonJS(schema_exports);

// schemas/course.schema.ts
var import_zod = require("zod");
var InstructorCourseFormSchema = import_zod.z.object({
  courseCode: import_zod.z.string().min(1, "Course code is required"),
  title: import_zod.z.string().min(1, "Title is required"),
  units: import_zod.z.coerce.number("Units must be a number").int("Units must be a whole number").min(1, "Units must be at least 1"),
  /** Plain-text catalog prerequisites (optional). */
  prerequisites: import_zod.z.string().max(200, "Prerequisites must be at most 200 characters").optional(),
  courseDescription: import_zod.z.string().max(1e3, "Course description must be at most 1000 characters").optional(),
  lectureHours: import_zod.z.number().min(0),
  labHours: import_zod.z.number().min(0),
  onlineHours: import_zod.z.number().min(0)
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
var import_zod2 = require("zod");
var Syllabus = import_zod2.z.object({
  academicYear: import_zod2.z.string().nullish().default(""),
  semester: import_zod2.z.string().nullish().default("1st Semester"),
  yearLevel: import_zod2.z.number().int().nullish().default(1),
  status: import_zod2.z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: import_zod2.z.boolean().optional(),
  deprecated: import_zod2.z.boolean().optional(),
  contents: import_zod2.z.json("Contents must be a valid JSON object").optional(),
  selectedProgramOutcomes: import_zod2.z.json().optional(),
  // approval tracking
  approvedAt: import_zod2.z.iso.datetime().optional(),
  approvedBy: import_zod2.z.string().optional(),
  rejectedAt: import_zod2.z.iso.datetime().optional(),
  rejectedBy: import_zod2.z.string().optional(),
  rejectionReason: import_zod2.z.string().optional(),
  templateId: import_zod2.z.string("Template ID is required"),
  courseId: import_zod2.z.string("Course code is required"),
  curriculumId: import_zod2.z.string("Curriculum ID is required"),
  creatorId: import_zod2.z.string().optional(),
  createdAt: import_zod2.z.iso.datetime().optional(),
  updatedAt: import_zod2.z.iso.datetime().optional()
});

// schemas/template-analysis.schema.ts
var import_zod3 = require("zod");
var DocxAnalysisSectionSchema = import_zod3.z.object({
  type: import_zod3.z.enum(["heading", "table", "paragraph"]),
  text: import_zod3.z.string().optional(),
  level: import_zod3.z.number().optional(),
  style: import_zod3.z.string().optional(),
  rows: import_zod3.z.number().optional(),
  cols: import_zod3.z.number().optional(),
  headerTexts: import_zod3.z.array(import_zod3.z.string()).optional(),
  cellPreview: import_zod3.z.array(import_zod3.z.array(import_zod3.z.string())).optional(),
  repeatable: import_zod3.z.boolean().optional(),
  position: import_zod3.z.number()
});
var DocxAnalysisSchema = import_zod3.z.object({
  sections: import_zod3.z.array(DocxAnalysisSectionSchema)
});
var SuggestedVariableSchema = import_zod3.z.object({
  name: import_zod3.z.string(),
  label: import_zod3.z.string().optional(),
  locked: import_zod3.z.boolean(),
  binding: import_zod3.z.string().optional(),
  confidence: import_zod3.z.number().optional(),
  defaultOnly: import_zod3.z.boolean().optional(),
  source: import_zod3.z.object({
    blockId: import_zod3.z.string(),
    rowIndex: import_zod3.z.number().optional(),
    cellIndex: import_zod3.z.number().optional(),
    clusterIndex: import_zod3.z.number().optional(),
    clusterEndIndex: import_zod3.z.number().optional()
  }).optional(),
  reason: import_zod3.z.string()
});
var SuggestedLoopFieldSchema = import_zod3.z.object({
  name: import_zod3.z.string(),
  label: import_zod3.z.string().optional(),
  cellIndex: import_zod3.z.number().optional(),
  locked: import_zod3.z.boolean().optional(),
  binding: import_zod3.z.string().optional()
});
var SuggestedLoopSchema = import_zod3.z.object({
  name: import_zod3.z.string(),
  label: import_zod3.z.string().optional(),
  source: import_zod3.z.object({
    tableBlockId: import_zod3.z.string().optional(),
    templateRowIndex: import_zod3.z.number().optional()
  }).optional(),
  section: import_zod3.z.string().optional(),
  binding: import_zod3.z.string().optional(),
  defaultOnly: import_zod3.z.boolean().optional(),
  minRows: import_zod3.z.number().optional(),
  maxRows: import_zod3.z.number().optional(),
  fields: import_zod3.z.array(SuggestedLoopFieldSchema),
  reason: import_zod3.z.string()
});
var SuggestedLockedFieldSchema = import_zod3.z.object({
  name: import_zod3.z.string(),
  value: import_zod3.z.union([import_zod3.z.string(), import_zod3.z.array(import_zod3.z.record(import_zod3.z.string(), import_zod3.z.string()))])
});
var TemplateClassificationSchema = import_zod3.z.object({
  variables: import_zod3.z.array(SuggestedVariableSchema),
  loops: import_zod3.z.array(SuggestedLoopSchema),
  lockedFields: import_zod3.z.array(SuggestedLockedFieldSchema),
  removeBlocks: import_zod3.z.array(import_zod3.z.string()).optional()
});

// schemas/template.schema.ts
var import_zod4 = require("zod");
var AiConfigSchema = import_zod4.z.object({
  enabled: import_zod4.z.boolean().optional(),
  promptHint: import_zod4.z.string().optional(),
  dependsOn: import_zod4.z.array(import_zod4.z.string()).optional()
});
var Template = import_zod4.z.object({
  id: import_zod4.z.string().optional(),
  name: import_zod4.z.string("Name is required").min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: import_zod4.z.string().optional(),
  status: import_zod4.z.enum(["active", "archived", "deprecated"]).optional(),
  path: import_zod4.z.string("Path is required").optional(),
  originalPath: import_zod4.z.string().optional().nullable(),
  version: import_zod4.z.number().optional(),
  structure: import_zod4.z.json().optional(),
  lockedFields: import_zod4.z.json().optional(),
  createdAt: import_zod4.z.iso.datetime().optional(),
  updatedAt: import_zod4.z.iso.datetime().optional()
});
var TemplateStructureSchema = import_zod4.z.object({
  variables: import_zod4.z.array(
    import_zod4.z.object({
      name: import_zod4.z.string(),
      label: import_zod4.z.string().optional(),
      locked: import_zod4.z.boolean(),
      binding: import_zod4.z.string().optional(),
      source: import_zod4.z.unknown().optional(),
      defaultOnly: import_zod4.z.boolean().optional(),
      richText: import_zod4.z.boolean().optional(),
      // Sample text lifted from the template's own paragraphs/tables at
      // analysis time. Generation prompts render it so the model matches the
      // template's format for rich sections.
      exampleContent: import_zod4.z.string().optional(),
      aiConfig: AiConfigSchema.optional()
    })
  ),
  loops: import_zod4.z.array(
    import_zod4.z.object({
      name: import_zod4.z.string(),
      label: import_zod4.z.string().optional(),
      binding: import_zod4.z.string().optional(),
      minRows: import_zod4.z.number().optional(),
      maxRows: import_zod4.z.number().optional(),
      source: import_zod4.z.unknown().optional(),
      defaultOnly: import_zod4.z.boolean().optional(),
      rendering: import_zod4.z.object({
        rowMode: import_zod4.z.enum(["repeat", "single"]).optional(),
        styleRowIndices: import_zod4.z.array(import_zod4.z.number()).optional()
      }).optional(),
      protectedColIndices: import_zod4.z.array(import_zod4.z.number()).optional(),
      geometry: import_zod4.z.unknown().optional(),
      // Sample rows lifted from the template's own table content at analysis
      // time. Generation prompts render them so the model matches the
      // template's per-row format for unlocked loops (locked loops carry
      // their rows in lockedFields instead).
      exampleRows: import_zod4.z.array(import_zod4.z.record(import_zod4.z.string(), import_zod4.z.string())).optional(),
      fields: import_zod4.z.array(
        import_zod4.z.object({
          name: import_zod4.z.string(),
          label: import_zod4.z.string().optional(),
          locked: import_zod4.z.boolean(),
          binding: import_zod4.z.string().optional(),
          cellIndex: import_zod4.z.number().optional(),
          richText: import_zod4.z.boolean().optional()
        })
      ),
      aiConfig: AiConfigSchema.optional()
    })
  ),
  sections: import_zod4.z.array(
    import_zod4.z.object({
      id: import_zod4.z.string(),
      label: import_zod4.z.string().optional(),
      kind: import_zod4.z.string().optional(),
      aiConfig: AiConfigSchema.optional()
    })
  ).optional(),
  sectionOrder: import_zod4.z.array(import_zod4.z.string()).optional(),
  removeBlocks: import_zod4.z.array(import_zod4.z.string()).optional()
});
var LockedLoopItemSchema = import_zod4.z.lazy(
  () => import_zod4.z.record(
    import_zod4.z.string(),
    import_zod4.z.union([import_zod4.z.string(), import_zod4.z.array(LockedLoopItemSchema)])
  )
);
var LockedFieldValueSchema = import_zod4.z.union([
  import_zod4.z.string(),
  import_zod4.z.array(LockedLoopItemSchema)
]);
var LockedFieldsRecordSchema = import_zod4.z.record(
  import_zod4.z.string(),
  LockedFieldValueSchema
);
var TemplateConfigurationSchema = import_zod4.z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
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
});
