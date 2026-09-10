import {
  TemplateConfigurationSchema,
  TemplateStructureSchema,
} from "@syllabus-system/shared";
import { z } from "zod";

export type TemplateStructure = z.infer<typeof TemplateStructureSchema>;

export type TemplateConfiguration = z.infer<typeof TemplateConfigurationSchema>;

export type AiConfig = {
  enabled?: boolean;
  promptHint?: string;
  dependsOn?: string[];
};

export interface TemplateField {
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  cellIndex?: number;
  richText?: boolean;
}

export interface TemplateLoop {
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
  fields?: TemplateField[];
  aiConfig?: AiConfig;
}

export interface TemplateVariable {
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  source?: unknown;
  defaultOnly?: boolean;
  richText?: boolean;
  /** Sample text from the template's own paragraphs/tables; shown to AI prompts. */
  exampleContent?: string;
  aiConfig?: AiConfig;
}
