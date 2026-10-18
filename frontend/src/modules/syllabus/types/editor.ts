import type { TemplateField } from "./syllabus";

export type EditableVariableSection = {
  id: string;
  label: string;
  kind: "variable";
  field: TemplateField;
  readOnly?: boolean;
  sectionTitle?: string;
  aiConfig?: { enabled: boolean; promptHint?: string; dependsOn?: string[] };
};

export type EditableLoopSection = {
  topicContentField?: string;
  id: string;
  label: string;
  kind: "loop";
  fields: TemplateField[];
  requirementPeriodContinuations?: boolean[];
  supportsCareWeek?: boolean;
  fixedLength?: number;
  minLength?: number;
  maxLength?: number;
  /** Curriculum PO/CO matrix: one multiline row; do not offer extra loop rows. */
  hideAddRow?: boolean;
  sectionTitle?: string;
  aiConfig?: { enabled: boolean; promptHint?: string; dependsOn?: string[] };
};

export type EditableSyllabusSection =
  | EditableVariableSection
  | EditableLoopSection;
