import type { CourseOutcomeItem } from "@/shared/types/syllabus";

export type SyllabusCreationContext = {
  programId: string;
  templateId: string | null;
  courseDescription?: string;
  outcomes: {
    id: string;
    code: string;
    text: string;
    indicators: { id: string; code: string; text: string }[];
  }[];
  courseOutcomes: CourseOutcomeItem[];
  choiceCatalogs: {
    key: string;
    label: string;
    selectionMode: "single" | "multiple";
    options: { id: string; label: string; archived?: boolean }[];
    fieldNames: string[];
    requiredFields: string[];
  }[];
  grading: { type: string; classStanding: number; examination: number; project: number };
  signatories: Record<string, { name: string; designation: string }>;
  revision: string;
  readiness: string[];
};
