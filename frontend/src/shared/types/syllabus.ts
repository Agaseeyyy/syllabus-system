import type { ProgramOutcome } from "./template";

export type AiConfig = {
  enabled: boolean;
  promptHint?: string;
  dependsOn?: string[];
};

export type TemplateField = {
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  cellIndex?: number;
  richText?: boolean;
  source?: unknown;
  aiConfig?: AiConfig;
};

export type TemplateLoop = {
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

export type SyllabusCourseMetadata = {
  courseCode: string;
  title: string;
  units?: number;
  courseDescription?: string | null;
  programs?: { id: string; name: string }[];
};

export type SyllabusDraft = {
  id: string;
  status: string;
  checkedAt?: string | null;
  isPublic?: boolean;
  publicShareToken?: string | null;
  academicYear: string;
  semester: string;
  yearLevel: number;
  course: SyllabusCourseMetadata;
  selectedProgramOutcomes: ProgramOutcome[];
  contents: SyllabusContents;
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
