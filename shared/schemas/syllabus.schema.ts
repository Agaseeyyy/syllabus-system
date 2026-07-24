import { z } from "zod";

export const Syllabus = z.object({
  academicYear: z
    .string("Academic year is required")
    .regex(/^\d{4}-\d{4}$/, "Academic year must be in the format YYYY-YYYY")
    .optional()
    .default(""),
  semester: z.enum(["1st Semester", "2nd Semester"]).optional().default("1st Semester"),
  yearLevel: z
    .number("Year level is required")
    .int("Year level must be an integer")
    .min(1)
    .max(4, "Year level must be between 1 and 4")
    .optional()
    .default(1),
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
  curriculumId: z.string("Curriculum ID is required"),
  creatorId: z.string().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
});
