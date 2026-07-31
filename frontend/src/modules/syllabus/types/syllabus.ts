import type { ProgramOutcome } from "@/modules/templates/types/template";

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
  creator?: { id: string; name: string } | null;
  instructors?: { id: string; name: string }[];
};

export type SectionStatus = "done" | "active" | "empty";

export type SectionProgress = {
  completed: number;
  total: number;
  status: SectionStatus;
};
