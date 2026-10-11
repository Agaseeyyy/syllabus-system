import { z } from "zod";
import { FieldValueSourceSchema } from "./syllabus-standards.schema.js";
import { TEMPLATE_SECTION_ROLES, TEMPLATE_COLUMN_ROLES } from "../template-semantics.js";
import { TemplateSemanticMappingSchema } from "./template.schema.js";

// --- Template Analysis Schemas ---

export const DocxAnalysisSectionSchema = z.object({
  type: z.enum(["heading", "table", "paragraph"]),
  text: z.string().optional(),
  level: z.number().optional(),
  style: z.string().optional(),
  rows: z.number().optional(),
  cols: z.number().optional(),
  headerTexts: z.array(z.string()).optional(),
  cellPreview: z.array(z.array(z.string())).optional(),
  repeatable: z.boolean().optional(),
  position: z.number(),
});

export const DocxAnalysisSchema = z.object({
  sections: z.array(DocxAnalysisSectionSchema),
});

export const SuggestedVariableSchema = z.object({
  name: z.string(),
  semantic: TemplateSemanticMappingSchema.optional(),
  semanticRole: z.enum(TEMPLATE_SECTION_ROLES).optional(),
  label: z.string().optional(),
  locked: z.boolean(),
  binding: z.string().optional(),
  valueSource: FieldValueSourceSchema.optional(),
  choiceCatalogKey: z.string().optional(),
  choiceFallbackSource: z.enum(["template", "user"]).optional(),
  required: z.boolean().optional(),
  confidence: z.number().optional(),
  defaultOnly: z.boolean().optional(),
  source: z
    .object({
      blockId: z.string(),
      drawingIndex: z.number().int().nonnegative().optional(),
      drawingParagraphIndex: z.number().int().nonnegative().optional(),
      drawingEndParagraphIndex: z.number().int().nonnegative().optional(),
      paragraphIndex: z.number().int().nonnegative().optional(),
      endBodyIndex: z.number().int().nonnegative().optional(),
      rowIndex: z.number().optional(),
      cellIndex: z.number().optional(),
      clusterIndex: z.number().optional(),
      clusterEndIndex: z.number().optional(),
    })
    .optional(),
  reason: z.string(),
});

export const SuggestedLoopFieldSchema = z.object({
  name: z.string(),
  semantic: TemplateSemanticMappingSchema.optional(),
  semanticRole: z.enum(TEMPLATE_COLUMN_ROLES).optional(),
  label: z.string().optional(),
  cellIndex: z.number().optional(),
  locked: z.boolean().optional(),
  binding: z.string().optional(),
  valueSource: FieldValueSourceSchema.optional(),
  choiceCatalogKey: z.string().optional(),
  choiceFallbackSource: z.enum(["template", "user"]).optional(),
  required: z.boolean().optional(),
});

export const SuggestedLoopSchema: z.ZodType<any> = z.object({
  name: z.string(),
  semantic: TemplateSemanticMappingSchema.optional(),
  semanticRole: z.enum(TEMPLATE_SECTION_ROLES).optional(),
  label: z.string().optional(),
  source: z
    .object({
      tableBlockId: z.string().optional(),
      templateRowIndex: z.number().optional(),
    })
    .optional(),
  section: z.string().optional(),
  binding: z.string().optional(),
  valueSource: FieldValueSourceSchema.optional(),
  choiceCatalogKey: z.string().optional(),
  choiceFallbackSource: z.enum(["template", "user"]).optional(),
  required: z.boolean().optional(),
  defaultOnly: z.boolean().optional(),
  minRows: z.number().optional(),
  maxRows: z.number().optional(),
  fields: z.array(SuggestedLoopFieldSchema),
  gradingRowBindings: z.array(z.enum(["classStanding", "examination", "project", "total", "template"]).nullable()).optional(),
  requirementRowBindings: z.array(z.enum(["midterm", "final", "template"]).nullable()).optional(),
  reason: z.string(),
});

export const SuggestedLockedFieldSchema = z.object({
  name: z.string(),
  value: z.union([z.string(), z.array(z.record(z.string(), z.string()))]),
});

export const TemplateClassificationSchema = z.object({
  variables: z.array(SuggestedVariableSchema),
  loops: z.array(SuggestedLoopSchema),
  lockedFields: z.array(SuggestedLockedFieldSchema),
  removeBlocks: z.array(z.string()).optional(),
});

export type DocxAnalysis = z.infer<typeof DocxAnalysisSchema>;
export type TemplateClassification = z.infer<typeof TemplateClassificationSchema>;
