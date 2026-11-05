import type { TemplateSemanticMapping } from "@syllabus-system/shared";

export type TemplateNeedsReviewItem = {
  kind: string;
  blockId?: string;
  variable?: string;
  message: string;
  headerTexts?: string[];
  headerRowIndex?: number;
  templateRowIndex?: number;
  rows?: number;
  cols?: number;
};

export type TemplateClassification = {
  variables: Array<{
    semantic?: TemplateSemanticMapping;
    name: string;
    label?: string;
    locked: boolean;
    valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
    choiceCatalogKey?: string;
    choiceFallbackSource?: "template" | "user";
    required?: boolean;
    binding?: string;
    source?: unknown;
    defaultOnly?: boolean;
    richText?: boolean;
    /** Sample text hydrated from the template's paragraphs/tables at analysis time. */
    exampleContent?: string;
    resourceContent?: "tools" | "references" | "mixed";
    referencePurpose?: "bibliography" | "additional";
    aiConfig?: {
      enabled?: boolean;
      promptHint?: string;
      dependsOn?: string[];
    };
    reason: string;
  }>;
  loops: Array<{
    semantic?: TemplateSemanticMapping;
    valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
    choiceCatalogKey?: string;
    choiceFallbackSource?: "template" | "user";
    required?: boolean;
    name: string;
    section?: string;
    label?: string;
    binding?: string;
    minRows?: number;
    maxRows?: number;
    source?: unknown;
    rendering?: {
      rowMode?: "repeat" | "single";
      styleRowIndices?: number[];
    };
    protectedColIndices?: number[];
    geometry?: {
      labelRegions: Array<{ col: number; rowStart: number; rowEnd: number; text: string }>;
      colDrift?: boolean;
    } | null;
    /** Sample rows hydrated from the template's table content at analysis time. */
    exampleRows?: Record<string, string>[];
    templateRows?: Record<string, string>[];
    outcomeLayout?: "stacked_cell";
    requirementRowBindings?: ("midterm" | "final" | "template" | null)[];
    requirementPeriodContinuations?: boolean[];
    topicSdgFieldId?: string | null;
    gradingRowBindings?: ("classStanding" | "examination" | "project" | "total" | "template" | null)[];
    aiConfig?: {
      enabled?: boolean;
      promptHint?: string;
      dependsOn?: string[];
    };
    fields: Array<{
      semantic?: TemplateSemanticMapping;
      valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
      choiceCatalogKey?: string;
      choiceFallbackSource?: "template" | "user";
      required?: boolean;
      name: string;
      label?: string;
      cellIndex?: number;
      locked?: boolean;
      binding?: string;
      richText?: boolean;
    }>;
    defaultOnly?: boolean;
    reason: string;
  }>;
  lockedFields: Array<{
    name: string;
    value: string | Array<Record<string, unknown>>;
  }>;
  removeBlocks?: string[];
  removeBodyIndices?: number[];
  needsReview?: TemplateNeedsReviewItem[];
  sectionOrder?: string[];
  sections?: Array<{
    id: string;
    label?: string;
    kind?: string;
    aiConfig?: { enabled?: boolean; promptHint?: string; dependsOn?: string[] };
  }>;
};

export type TemplateSemanticStructure = {
  sections?: Array<{
    blockId: string;
    type: "paragraph" | "table";
    text?: string;
    fullText?: string;
    fullRows?: string[][];
    cellPreview?: string[][];
    position?: number;
    headerTexts?: string[];
    headerRowIndex?: number;
    rows?: number;
    cols?: number;
  }>;
};

export type LockedLoopItem = {
  [key: string]: string | LockedLoopItem[] | undefined;
  children?: LockedLoopItem[];
};

export type LockedFieldsState = Record<string, string | LockedLoopItem[]>;
