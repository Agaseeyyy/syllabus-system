// schemas/schema.ts
import { z } from "zod";
var Template = z.object({
  id: z.string().optional(),
  name: z.string("Name is required").min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: z.string().optional(),
  status: z.enum(["active", "archived", "deprecated"]).optional(),
  path: z.string("Path is required").optional(),
  version: z.number().optional(),
  structure: z.json().optional(),
  lockedFields: z.json().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional()
});
var Syllabus = z.object({
  academicYear: z.string("Academic year is required").regex(/^\d{4}-\d{4}$/, "Academic year must be in the format YYYY-YYYY"),
  semester: z.enum(["1st Semester", "2nd Semester"]),
  yearLevel: z.number("Year level is required").int("Year level must be an integer").min(1).max(4, "Year level must be between 1 and 4"),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: z.boolean().optional(),
  deprecated: z.boolean().optional(),
  contents: z.json("Contents must be a valid JSON object").optional(),
  // approval tracking
  approvedAt: z.iso.datetime().optional(),
  approvedBy: z.string().optional(),
  rejectedAt: z.iso.datetime().optional(),
  rejectedBy: z.string().optional(),
  rejectionReason: z.string().optional(),
  templateId: z.string("Template ID is required"),
  courseId: z.string("Course code is required"),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional()
});
var TemplateStructureSchema = z.object({
  variables: z.array(
    z.object({
      name: z.string(),
      locked: z.boolean()
    })
  ),
  loops: z.array(
    z.object({
      name: z.string(),
      fields: z.array(
        z.object({
          name: z.string(),
          locked: z.boolean()
        })
      )
    })
  )
});
var LockedFieldValueSchema = z.union([
  z.string(),
  z.array(z.record(z.string(), z.string()))
]);
var LockedFieldsRecordSchema = z.record(
  z.string(),
  LockedFieldValueSchema
);
var TemplateConfigurationSchema = z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema
});
export {
  LockedFieldValueSchema,
  LockedFieldsRecordSchema,
  Syllabus,
  Template,
  TemplateConfigurationSchema,
  TemplateStructureSchema
};
