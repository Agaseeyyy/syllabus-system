import type { TemplateField } from "./syllabus";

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
