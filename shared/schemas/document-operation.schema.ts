import { z } from "zod";

export const DocumentOperationKindSchema = z.enum([
  "replace_text", "insert_text", "delete_text", "format_text", "set_list",
  "insert_rows", "delete_rows", "move_rows", "insert_columns", "delete_columns",
  "move_columns", "merge_cells", "split_cell",
]);

// Targets are opaque server-issued catalogue IDs, never heading names or offsets.
export const DocumentOperationPlanSchema = z.object({
  kind: DocumentOperationKindSchema,
  targetId: z.string().min(1),
  selectionIds: z.array(z.string().min(1)).max(100),
  anchorId: z.string().nullable(),
  position: z.enum(["before", "after", "end"]),
  findText: z.string().nullable(),
  mark: z.enum(["bold", "italic", "underline", "strike"]).nullable(),
  listType: z.enum(["ordered", "unordered"]).nullable(),
  count: z.number().int().min(1).max(100),
  instruction: z.string().min(1),
}).strict();

export const DocumentOperationSchema = DocumentOperationPlanSchema.extend({
  id: z.string().min(1),
  dependsOn: z.array(z.string()),
}).strict();

export const DocumentOperationDecisionSchema = z.object({
  groupId: z.string().min(1),
  operationId: z.string().min(1),
  decision: z.enum(["accept", "reject"]),
}).strict();

export type DocumentOperation = z.infer<typeof DocumentOperationSchema>;
export type DocumentOperationDecision = z.infer<typeof DocumentOperationDecisionSchema>;
