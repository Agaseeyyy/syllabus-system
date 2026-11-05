import { z } from "zod";
import { FieldValueSourceSchema } from "./syllabus-standards.schema.js";
import { TEMPLATE_SECTION_ROLES, TEMPLATE_COLUMN_ROLES } from "../template-semantics.js";

export const TemplateAlignmentSchema = z.enum(["left", "center", "right", "justify"]);
export type TemplateAlignment = z.infer<typeof TemplateAlignmentSchema>;

export const TemplateSemanticMappingSchema = z.object({
  id: z.string().uuid(),
  role: z.enum([...TEMPLATE_SECTION_ROLES, ...TEMPLATE_COLUMN_ROLES]),
  confirmed: z.boolean(),
});

export const AiConfigSchema = z.object({
  enabled: z.boolean().optional(),
  promptHint: z.string().optional(),
  dependsOn: z.array(z.string()).optional(),
});


export const Template = z.object({
  id: z.string().optional(),
  name: z
    .string("Name is required")
    .min(4, "Name must be at least 4 characters")
    .max(100, "Name must be less than 100 characters"),
  description: z.string().optional(),
  status: z.enum(["active", "archived", "deprecated"]).optional(),
  path: z.string("Path is required").optional(),
  originalPath: z.string().optional().nullable(),
  version: z.number().optional(),
  structure: z.json().optional(),
  lockedFields: z.json().optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
});

export const TemplateStructureSchema = z.object({
  variables: z.array(
    z.object({
      name: z.string(),
      semantic: TemplateSemanticMappingSchema.optional(),
      label: z.string().optional(),
      locked: z.boolean(),
      binding: z.string().optional(),
      valueSource: FieldValueSourceSchema.optional(),
      choiceCatalogKey: z.string().optional(),
      choiceFallbackSource: z.enum(["template", "user"]).optional(),
      required: z.boolean().optional(),
      source: z.unknown().optional(),
      defaultOnly: z.boolean().optional(),
      richText: z.boolean().optional(),
      defaultAlignment: TemplateAlignmentSchema.optional(),
      // Sample text lifted from the template's own paragraphs/tables at
      // analysis time. Generation prompts render it so the model matches the
      // template's format for rich sections.
      exampleContent: z.string().optional(),
      resourceContent: z.enum(["tools", "references", "mixed"]).optional(),
      // Omitted values retain the legacy exhaustive bibliography contract.
      referencePurpose: z.enum(["bibliography", "additional"]).optional(),
      gradingTemplate: z.string().optional(),
      aiConfig: AiConfigSchema.optional(),
    }),
  ),
  loops: z.array(
    z.object({
      name: z.string(),
      semantic: TemplateSemanticMappingSchema.optional(),
      topicSdgFieldId: z.string().uuid().nullable().optional(),
      label: z.string().optional(),
      binding: z.string().optional(),
      valueSource: FieldValueSourceSchema.optional(),
      choiceCatalogKey: z.string().optional(),
      choiceFallbackSource: z.enum(["template", "user"]).optional(),
      required: z.boolean().optional(),
      minRows: z.number().optional(),
      maxRows: z.number().optional(),
      source: z.unknown().optional(),
      defaultOnly: z.boolean().optional(),
      rendering: z
        .object({
          rowMode: z.enum(["repeat", "single"]).optional(),
          styleRowIndices: z.array(z.number()).optional(),
        })
        .optional(),
      protectedColIndices: z.array(z.number()).optional(),
      geometry: z.unknown().optional(),
      // Sample rows lifted from the template's own table content at analysis
      // time. Generation prompts render them so the model matches the
      // template's per-row format for unlocked loops (locked loops carry
      // their rows in lockedFields instead).
      exampleRows: z.array(z.record(z.string(), z.string())).optional(),
      templateRows: z.array(z.record(z.string(), z.string())).optional(),
      outcomeLayout: z.enum(["stacked_cell"]).optional(),
      gradingRowBindings: z.array(z.enum(["classStanding", "examination", "project", "total", "template"]).nullable()).optional(),
      requirementRowBindings: z.array(z.enum(["midterm", "final", "template"]).nullable()).optional(),
      requirementPeriodContinuations: z.array(z.boolean()).optional(),
      fields: z.array(
        z.object({
          name: z.string(),
          semantic: TemplateSemanticMappingSchema.optional(),
          label: z.string().optional(),
          locked: z.boolean(),
          binding: z.string().optional(),
          valueSource: FieldValueSourceSchema.optional(),
          choiceCatalogKey: z.string().optional(),
          choiceFallbackSource: z.enum(["template", "user"]).optional(),
          required: z.boolean().optional(),
          cellIndex: z.number().optional(),
          richText: z.boolean().optional(),
          defaultAlignment: TemplateAlignmentSchema.optional(),
        }),
      ),
      aiConfig: AiConfigSchema.optional(),
    }),
  ),
  sections: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().optional(),
        kind: z.string().optional(),
        aiConfig: AiConfigSchema.optional(),
      }),
    )
    .optional(),
  sectionOrder: z.array(z.string()).optional(),
  removeBlocks: z.array(z.string()).optional(),
  // Author paragraphs the analysis bound to nothing, addressed by body element
  // index rather than a p_N id. The build deletes them so the reusable template
  // carries no content it cannot fill.
  removeBodyIndices: z.array(z.number().int()).optional(),
  breakBeforeBodyIndex: z.number().int().nonnegative().optional(),
  // Set on a replacement upload until staff re-analyzes its mapping.
  analysisPending: z.boolean().optional(),
});

const LockedLoopItemSchema: z.ZodTypeAny = z.lazy(() =>
  z.record(
    z.string(),
    z.union([z.string(), z.array(LockedLoopItemSchema)]),
  ),
);

export const LockedFieldValueSchema = z.union([
  z.string(),
  z.array(LockedLoopItemSchema),
]);

export const LockedFieldsRecordSchema = z.record(
  z.string(),
  LockedFieldValueSchema,
);

export const TemplateConfigurationSchema = z.object({
  structure: TemplateStructureSchema,
  lockedFields: LockedFieldsRecordSchema,
});
