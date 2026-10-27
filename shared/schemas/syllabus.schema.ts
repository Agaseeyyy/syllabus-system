import { z } from "zod";
import { ChoiceSelectionsSchema } from "./syllabus-standards.schema.js";

export const Syllabus = z.object({
  academicYear: z.string().nullish().default(""),
  semester: z.string().nullish().default("1st Semester"),
  yearLevel: z.number().int().nullish().default(1),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]).optional(),
  archived: z.boolean().optional(),
  deprecated: z.boolean().optional(),
  contents: z.json("Contents must be a valid JSON object").optional(),
  courseDescription: z.string().max(20000).optional(),
  selectedProgramOutcomes: z.json().optional(),
  selectedProgramOutcomeIds: z.array(z.string().min(1)).max(100).optional(),
  choiceSelections: ChoiceSelectionsSchema.optional(),
  standardsRevision: z.string().optional(),

  // approval tracking
  approvedAt: z.iso.datetime().optional(),
  approvedBy: z.string().optional(),
  rejectedAt: z.iso.datetime().optional(),
  rejectedBy: z.string().optional(),
  rejectionReason: z.string().optional(),

  templateId: z.string("Template ID is required"),
  courseId: z.string("Course code is required"),
  curriculumId: z.string("Curriculum ID is required"),
  creatorId: z.string().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
  expectedUpdatedAt: z.string().optional(),
  baseUpdatedAt: z.string().optional(),
});
