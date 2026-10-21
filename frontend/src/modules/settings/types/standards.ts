export type ProgramIndicator = { id: string; code: string; text: string };
export type ProgramStandardOutcome = {
  id: string;
  code: string;
  text: string;
  indicators: ProgramIndicator[];
};
export type Signatory = { name: string; designation: string; userId?: string };
export type ProgramStandards = {
  programId: string;
  revision: number;
  outcomes: ProgramStandardOutcome[];
  chair: Signatory;
};
export type ChoiceCatalog = {
  id: string;
  key: string;
  scopeKey: string;
  programId: string | null;
  label: string;
  selectionMode: "single" | "multiple";
  options: { id: string; label: string; archived?: boolean }[];
  revision: number;
  archived?: boolean;
};
export type CourseOutcomeItem = { id: string; code: string; text: string };
export type CourseOutcomeCatalog = {
  id: string;
  programId: string;
  courseId: string;
  items: CourseOutcomeItem[];
  revision: number;
  updatedAt?: string;
};
export type CourseOption = { id: string; courseCode: string; title: string };
