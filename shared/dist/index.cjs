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

// index.ts
var index_exports = {};
__export(index_exports, {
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
module.exports = __toCommonJS(index_exports);

// schemas/schema.ts
var import_zod = require("zod");
var Template = import_zod.z.object({
  id: import_zod.z.string().optional(),
  name: import_zod.z.string("Name is required").min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: import_zod.z.string().optional(),
  status: import_zod.z.enum(["active", "archived", "deprecated"]).optional(),
  path: import_zod.z.string("Path is required").optional(),
  originalPath: import_zod.z.string().optional().nullable(),
  version: import_zod.z.number().optional(),
  structure: import_zod.z.json().optional(),
  lockedFields: import_zod.z.json().optional(),
  createdAt: import_zod.z.iso.datetime().optional(),
  updatedAt: import_zod.z.iso.datetime().optional()
});
var Syllabus = import_zod.z.object({
  academicYear: import_zod.z.string("Academic year is required").regex(/^\d{4}-\d{4}$/, "Academic year must be in the format YYYY-YYYY"),
  semester: import_zod.z.enum(["1st Semester", "2nd Semester"]),
  yearLevel: import_zod.z.number("Year level is required").int("Year level must be an integer").min(1).max(4, "Year level must be between 1 and 4"),
  status: import_zod.z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: import_zod.z.boolean().optional(),
  deprecated: import_zod.z.boolean().optional(),
  contents: import_zod.z.json("Contents must be a valid JSON object").optional(),
  selectedProgramOutcomes: import_zod.z.json().optional(),
  // approval tracking
  approvedAt: import_zod.z.iso.datetime().optional(),
  approvedBy: import_zod.z.string().optional(),
  rejectedAt: import_zod.z.iso.datetime().optional(),
  rejectedBy: import_zod.z.string().optional(),
  rejectionReason: import_zod.z.string().optional(),
  templateId: import_zod.z.string("Template ID is required"),
  courseId: import_zod.z.string("Course code is required"),
  createdAt: import_zod.z.iso.datetime().optional(),
  updatedAt: import_zod.z.iso.datetime().optional()
});
var TemplateStructureSchema = import_zod.z.object({
  variables: import_zod.z.array(
    import_zod.z.object({
      name: import_zod.z.string(),
      locked: import_zod.z.boolean(),
      binding: import_zod.z.string().optional(),
      source: import_zod.z.unknown().optional(),
      defaultOnly: import_zod.z.boolean().optional(),
      richText: import_zod.z.boolean().optional()
    })
  ),
  loops: import_zod.z.array(
    import_zod.z.object({
      name: import_zod.z.string(),
      binding: import_zod.z.string().optional(),
      minRows: import_zod.z.number().optional(),
      maxRows: import_zod.z.number().optional(),
      source: import_zod.z.unknown().optional(),
      defaultOnly: import_zod.z.boolean().optional(),
      rendering: import_zod.z.object({
        rowMode: import_zod.z.enum(["repeat", "single"]).optional(),
        styleRowIndices: import_zod.z.array(import_zod.z.number()).optional()
      }).optional(),
      fields: import_zod.z.array(
        import_zod.z.object({
          name: import_zod.z.string(),
          locked: import_zod.z.boolean(),
          binding: import_zod.z.string().optional(),
          cellIndex: import_zod.z.number().optional(),
          richText: import_zod.z.boolean().optional()
        })
      )
    })
  ),
  removeBlocks: import_zod.z.array(import_zod.z.string()).optional()
});
var LockedLoopItemSchema = import_zod.z.lazy(
  () => import_zod.z.record(
    import_zod.z.string(),
    import_zod.z.union([import_zod.z.string(), import_zod.z.array(LockedLoopItemSchema)])
  )
);
var LockedFieldValueSchema = import_zod.z.union([
  import_zod.z.string(),
  import_zod.z.array(LockedLoopItemSchema)
]);
var LockedFieldsRecordSchema = import_zod.z.record(
  import_zod.z.string(),
  LockedFieldValueSchema
);
var TemplateConfigurationSchema = import_zod.z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema
});
var InstructorCourseFormSchema = import_zod.z.object({
  courseCode: import_zod.z.string().min(1, "Course code is required"),
  title: import_zod.z.string().min(1, "Title is required"),
  units: import_zod.z.coerce.number("Units must be a number").int("Units must be a whole number").min(1, "Units must be at least 1"),
  programId: import_zod.z.string().min(1, "Program is required"),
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
var DocxAnalysisSectionSchema = import_zod.z.object({
  type: import_zod.z.enum(["heading", "table", "paragraph"]),
  text: import_zod.z.string().optional(),
  level: import_zod.z.number().optional(),
  style: import_zod.z.string().optional(),
  rows: import_zod.z.number().optional(),
  cols: import_zod.z.number().optional(),
  headerTexts: import_zod.z.array(import_zod.z.string()).optional(),
  cellPreview: import_zod.z.array(import_zod.z.array(import_zod.z.string())).optional(),
  repeatable: import_zod.z.boolean().optional(),
  position: import_zod.z.number()
});
var DocxAnalysisSchema = import_zod.z.object({
  sections: import_zod.z.array(DocxAnalysisSectionSchema)
});
var SuggestedVariableSchema = import_zod.z.object({
  name: import_zod.z.string(),
  label: import_zod.z.string().optional(),
  locked: import_zod.z.boolean(),
  binding: import_zod.z.string().optional(),
  confidence: import_zod.z.number().optional(),
  defaultOnly: import_zod.z.boolean().optional(),
  source: import_zod.z.object({
    blockId: import_zod.z.string(),
    rowIndex: import_zod.z.number().optional(),
    cellIndex: import_zod.z.number().optional(),
    clusterIndex: import_zod.z.number().optional(),
    clusterEndIndex: import_zod.z.number().optional()
  }).optional(),
  reason: import_zod.z.string()
});
var SuggestedLoopFieldSchema = import_zod.z.object({
  name: import_zod.z.string(),
  label: import_zod.z.string().optional(),
  cellIndex: import_zod.z.number().optional(),
  locked: import_zod.z.boolean().optional(),
  binding: import_zod.z.string().optional()
});
var SuggestedLoopSchema = import_zod.z.object({
  name: import_zod.z.string(),
  label: import_zod.z.string().optional(),
  source: import_zod.z.object({
    tableBlockId: import_zod.z.string().optional(),
    templateRowIndex: import_zod.z.number().optional(),
    startBlockId: import_zod.z.string().optional(),
    endBlockId: import_zod.z.string().optional(),
    loopOver: import_zod.z.enum(["row", "column", "paragraph", "content", "list"]).optional()
  }).optional(),
  section: import_zod.z.string().optional(),
  binding: import_zod.z.string().optional(),
  defaultOnly: import_zod.z.boolean().optional(),
  startRow: import_zod.z.number().optional(),
  endRow: import_zod.z.number().optional(),
  minRows: import_zod.z.number().optional(),
  maxRows: import_zod.z.number().optional(),
  fields: import_zod.z.array(SuggestedLoopFieldSchema),
  reason: import_zod.z.string()
});
var SuggestedLockedFieldSchema = import_zod.z.object({
  name: import_zod.z.string(),
  value: import_zod.z.union([import_zod.z.string(), import_zod.z.array(import_zod.z.record(import_zod.z.string(), import_zod.z.string()))])
});
var TemplateClassificationSchema = import_zod.z.object({
  variables: import_zod.z.array(SuggestedVariableSchema),
  loops: import_zod.z.array(SuggestedLoopSchema),
  lockedFields: import_zod.z.array(SuggestedLockedFieldSchema),
  removeBlocks: import_zod.z.array(import_zod.z.string()).optional()
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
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
