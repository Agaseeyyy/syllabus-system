import type { GradingProfiles, RequirementSchedules } from "@syllabus-system/shared";

export type Settings = {
  id: string;
  academicYear: string;
  semester: string;
  termWeeks: number;
  syllabusDeadlineAt: string | null;
  updatedAt: string;
  defaultTemplateId?: string | null;
  standardsRevision?: number;
  sharedSignatories?: { dean?: { name: string; designation: string } };
  gradingProfiles?: GradingProfiles;
  requirementSchedules?: RequirementSchedules;
};
