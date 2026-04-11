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
  LockedFieldValueSchema: () => LockedFieldValueSchema,
  LockedFieldsRecordSchema: () => LockedFieldsRecordSchema,
  Syllabus: () => Syllabus,
  Template: () => Template,
  TemplateConfigurationSchema: () => TemplateConfigurationSchema,
  TemplateStructureSchema: () => TemplateStructureSchema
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
      locked: import_zod.z.boolean()
    })
  ),
  loops: import_zod.z.array(
    import_zod.z.object({
      name: import_zod.z.string(),
      fields: import_zod.z.array(
        import_zod.z.object({
          name: import_zod.z.string(),
          locked: import_zod.z.boolean()
        })
      )
    })
  )
});
var LockedFieldValueSchema = import_zod.z.union([
  import_zod.z.string(),
  import_zod.z.array(import_zod.z.record(import_zod.z.string(), import_zod.z.string()))
]);
var LockedFieldsRecordSchema = import_zod.z.record(
  import_zod.z.string(),
  LockedFieldValueSchema
);
var TemplateConfigurationSchema = import_zod.z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  LockedFieldValueSchema,
  LockedFieldsRecordSchema,
  Syllabus,
  Template,
  TemplateConfigurationSchema,
  TemplateStructureSchema
});
