import {
  TemplateConfigurationSchema,
  TemplateStructureSchema,
  type TemplateSemanticMapping,
  type TemplateAlignment,
} from "@syllabus-system/shared";
import { z } from "zod";

export type TemplateStructure = z.infer<typeof TemplateStructureSchema> & {
  analysisPending?: boolean;
};

export type TemplateConfiguration = z.infer<typeof TemplateConfigurationSchema>;

export type AiConfig = {
  enabled?: boolean;
  promptHint?: string;
  dependsOn?: string[];
};

export interface TemplateField {
  defaultAlignment?: TemplateAlignment;
  semantic?: TemplateSemanticMapping;
  valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
  choiceCatalogKey?: string;
  choiceFallbackSource?: "template" | "user";
  required?: boolean;
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  cellIndex?: number;
  richText?: boolean;
}

export interface TemplateLoop {
  semantic?: TemplateSemanticMapping;
  valueSource?: TemplateField["valueSource"];
  choiceCatalogKey?: string;
  required?: boolean;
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
  protectedColIndices?: number[];
  geometry?: unknown;
  /** Sample rows from the template's own table; shown to AI generation prompts. */
  exampleRows?: Record<string, string>[];
  templateRows?: Record<string, string>[];
  outcomeLayout?: "stacked_cell";
  topicSdgFieldId?: string | null;
  gradingRowBindings?: ("classStanding" | "examination" | "project" | "total" | "template" | null)[];
  requirementRowBindings?: ("midterm" | "final" | "template" | null)[];
  requirementPeriodContinuations?: boolean[];
  fields?: TemplateField[];
  aiConfig?: AiConfig;
}

export interface TemplateVariable {
  resourceContent?: "tools" | "references" | "mixed";
  referencePurpose?: "bibliography" | "additional";
  defaultAlignment?: TemplateAlignment;
  semantic?: TemplateSemanticMapping;
  valueSource?: TemplateField["valueSource"];
  choiceCatalogKey?: string;
  choiceFallbackSource?: "template" | "user";
  required?: boolean;
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  source?: unknown;
  defaultOnly?: boolean;
  richText?: boolean;
  /** Sample text from the template's own paragraphs/tables; shown to AI prompts. */
  exampleContent?: string;
  gradingTemplate?: string;
  aiConfig?: AiConfig;
}

export type TemplateChoiceList = {
  key: string;
  label: string;
  archived?: boolean;
  scope?: "shared" | "program";
  optionCount?: number;
  optionPreview?: string[];
};
