import type { ProgramOutcome } from "./template";
import type { TemplateSemanticMapping, TemplateAlignment } from "@syllabus-system/shared";

export type AiConfig = {
  enabled: boolean;
  promptHint?: string;
  dependsOn?: string[];
};

export type TemplateField = {
  defaultAlignment?: TemplateAlignment;
  semantic?: TemplateSemanticMapping;
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  cellIndex?: number;
  richText?: boolean;
  source?: unknown;
  aiConfig?: AiConfig;
  valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
  choiceCatalogKey?: string;
  required?: boolean;
};

export type TemplateLoop = {
  semantic?: TemplateSemanticMapping;
  exampleRows?: Record<string, string>[];
  templateRows?: Record<string, string>[];
  outcomeLayout?: "stacked_cell";
  protectedColIndices?: number[];
  requirementPeriodContinuations?: boolean[];
  name: string;
  label?: string;
  binding?: string;
  minRows?: number;
  maxRows?: number;
  source?: unknown;
  defaultOnly?: boolean;
  rendering?: {
    rowMode?: "repeat" | "single";
    styleRowIndices?: number[];
  };
  fields?: TemplateField[];
  aiConfig?: AiConfig;
  valueSource?: TemplateField["valueSource"];
  choiceCatalogKey?: string;
  required?: boolean;
};

export type TemplateStructure = {
  variables?: TemplateField[];
  loops?: TemplateLoop[];
  sections?: Array<{ id: string; label?: string; aiConfig?: AiConfig }>;
  sectionOrder?: string[];
};

export type SyllabusLoopRow = {
  [key: string]: string | SyllabusLoopRow[] | undefined;
  children?: SyllabusLoopRow[];
  row_type?: string;
};

export type SyllabusContents = Record<string, string | SyllabusLoopRow[]>;

export type CourseOutcomeItem = { id: string; code: string; text: string };

export type SyllabusChoiceCatalog = {
  key: string;
  label: string;
  selectionMode: "single" | "multiple";
  options: { id: string; label: string; archived?: boolean }[];
  fieldNames: string[];
  requiredFields: string[];
};

export type SyllabusCourseMetadata = {
  courseCode: string;
  title: string;
  units?: number;
  courseDescription?: string | null;
  programs?: { id: string; name: string }[];
};

export type SyllabusDraft = {
  id: string;
  courseId?: string;
  curriculumId?: string;
  status: string;
  // Canonical concurrency baseline. Serialized from the record's `updatedAt`;
  // null only for the transient fallback draft, which carries no trusted version.
  updatedAt?: string | null;
  checkedAt?: string | null;
  isPublic?: boolean;
  publicShareToken?: string | null;
  academicYear: string;
  semester: string;
  yearLevel: number;
  course: SyllabusCourseMetadata;
  selectedProgramOutcomes: ProgramOutcome[];
  contents: SyllabusContents;
  selectedProgramOutcomeIds?: string[];
  choiceSelections?: Record<string, string[]>;
  standardsRevision?: string | null;
  standardsSnapshot?: { rowIdentities?: Record<string, string[]> } | null;
  standardsReadiness?: string[];
  standardsContext?: {
    courseDescription?: string;
    programId: string;
    templateId: string | null;
    outcomes: { id: string; code: string; text: string; indicators: { id: string; code: string; text: string }[] }[];
    courseOutcomes: CourseOutcomeItem[];
    choiceCatalogs: SyllabusChoiceCatalog[];
    grading: { type: string; classStanding: number; examination: number; project: number };
    signatories: Record<string, { name: string; designation: string }>;
    revision: string;
    readiness: string[];
  } | null;
  template: {
    id: string;
    structure: TemplateStructure;
    lockedFields?: Record<string, unknown>;
  };
  creator?: { id: string; name: string } | null;
  instructors?: { id: string; name: string }[];
};

export type SectionStatus = "done" | "active" | "empty";

export type SectionProgress = {
  completed: number;
  total: number;
  status: SectionStatus;
};
