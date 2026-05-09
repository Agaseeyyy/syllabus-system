export type TemplateField = {
  name: string;
  locked?: boolean;
};

export type TemplateLoop = {
  name: string;
  fields?: TemplateField[];
};

export type TemplateStructure = {
  variables?: TemplateField[];
  loops?: TemplateLoop[];
};

export type SyllabusLoopRow = Record<string, string>;

export type SyllabusContents = Record<string, string | SyllabusLoopRow[]>;

export type SyllabusCourseMetadata = {
  courseCode: string;
  title: string;
  units?: number;
  programs?: { id: string; name: string }[];
};

export type SyllabusDraft = {
  id: string;
  status: string;
  academicYear: string;
  semester: string;
  yearLevel: number;
  course: SyllabusCourseMetadata;
  contents: SyllabusContents;
  template: {
    structure: TemplateStructure;
  };
};

export type EditableVariableSection = {
  id: string;
  label: string;
  kind: "variable";
  field: TemplateField;
};

export type EditableLoopSection = {
  id: string;
  label: string;
  kind: "loop";
  fields: TemplateField[];
  fixedLength?: number;
  minLength?: number;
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
