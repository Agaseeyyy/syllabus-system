import type { ProgramOutcome } from "@/shared/lib/program-outcomes";

// ─── Create Syllabus wizard ────────────────────────────────────────────────────

export type SemesterValue = "1st Semester" | "2nd Semester";

export type Course = {
  id: string;
  code: string;
  title: string;
  units: string;
  classes: string;
  courseDescription?: string | null;
  locked?: boolean;
};

export type TemplateField = {
  name: string;
  locked?: boolean;
  binding?: string;
  cellIndex?: number;
  richText?: boolean;
};

export type TemplateLoop = {
  name: string;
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
};

export type TemplateStructure = {
  variables?: TemplateField[];
  loops?: TemplateLoop[];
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
  academicYear: string;
  semester: string;
  yearLevel: number;
  course: SyllabusCourseMetadata;
  selectedProgramOutcomes: ProgramOutcome[];
  contents: SyllabusContents;
  template: {
    id: string;
    structure: TemplateStructure;
  };
};

export type EditableVariableSection = {
  id: string;
  label: string;
  kind: "variable";
  field: TemplateField;
  readOnly?: boolean;
};

export type EditableLoopSection = {
  id: string;
  label: string;
  kind: "loop";
  fields: TemplateField[];
  supportsCareWeek?: boolean;
  fixedLength?: number;
  minLength?: number;
  maxLength?: number;
  /** Curriculum PO/CO matrix: one multiline row; do not offer extra loop rows. */
  hideAddRow?: boolean;
};

export type EditableSyllabusSection =
  | EditableVariableSection
  | EditableLoopSection;

export type SectionStatus = "done" | "active" | "empty";

export type SectionProgress = {
  completed: number;
  total: number;
  status: SectionStatus;
};

export type SyllabusDraftFormValues = {
  contents: SyllabusContents;
};

export type SyllabusAiSuggestion = {
  mode: "full" | "section";
  targetSection?: string;
  suggestion: Partial<SyllabusContents>;
  sources?: { title: string; uri: string }[];
};

export * from "@/modules/syllabus/types/syllabus-section";

export type {
  CopilotContext,
  AICopilotPanelProps,
} from "@/modules/syllabus/types/ai-copilot";
export type { ProgramOutcome } from "@/modules/syllabus/types/ai-copilot";

export type {
  InstructorSyllabus,
  InstructorSyllabusStatus,
} from "@/modules/syllabus/types/instructor-syllabus";
