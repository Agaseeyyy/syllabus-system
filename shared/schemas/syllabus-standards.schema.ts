import { z } from "zod";

export const FieldValueSourceSchema = z.enum([
  "template", "program", "course", "grading", "choice", "user",
]);

const catalogId = z.string().trim().min(1).max(100);
const catalogText = z.string().trim().min(1).max(10000);

export const ProgramIndicatorSchema = z.object({
  id: catalogId,
  code: z.string().trim().min(1).max(50),
  text: catalogText,
});

export const ProgramOutcomeCatalogSchema = z.array(z.object({
  id: catalogId,
  code: z.string().trim().min(1).max(50),
  text: catalogText,
  indicators: z.array(ProgramIndicatorSchema).min(1).max(100),
})).max(100).superRefine((outcomes, ctx) => {
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const outcome of outcomes) {
    if (ids.has(outcome.id) || codes.has(outcome.code.toLowerCase())) {
      ctx.addIssue({ code: "custom", message: "Outcome IDs and codes must be unique." });
    }
    ids.add(outcome.id);
    codes.add(outcome.code.toLowerCase());
    for (const indicator of outcome.indicators) {
      if (ids.has(indicator.id)) {
        ctx.addIssue({ code: "custom", message: "Indicator IDs must be unique." });
      }
      ids.add(indicator.id);
    }
  }
});

export const SignatorySchema = z.object({
  name: z.string().trim().max(200),
  designation: z.string().trim().max(200),
  userId: catalogId.optional(),
});

export const ProgramSyllabusSettingsInputSchema = z.object({
  revision: z.number().int().nonnegative(),
  outcomes: ProgramOutcomeCatalogSchema,
  chair: SignatorySchema,
});

export const ChoiceCatalogInputSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/).max(100),
  programId: catalogId.nullable().optional(),
  label: z.string().trim().min(1).max(200),
  selectionMode: z.enum(["single", "multiple"]),
  options: z.array(z.object({
    id: catalogId,
    label: z.string().trim().min(1).max(1000),
    archived: z.boolean().optional(),
  })).max(500).refine(options => new Set(options.map(o => o.id)).size === options.length,
    "Option IDs must be unique."),
  revision: z.number().int().nonnegative(),
  archived: z.boolean().optional(),
});

export const ChoiceSelectionsSchema = z.record(z.string(), z.array(catalogId).max(500));

export type ProgramSyllabusSettingsInput = z.infer<typeof ProgramSyllabusSettingsInputSchema>;
export type ChoiceCatalogInput = z.infer<typeof ChoiceCatalogInputSchema>;
export type FieldValueSource = z.infer<typeof FieldValueSourceSchema>;
