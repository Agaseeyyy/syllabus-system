import { z } from "zod";
import { DocumentOperationDecisionSchema } from "./document-operation.schema.js";

export const AiUpdateOperationSchema = z.enum([
  "APPEND",
  "REFINE",
  "REPLACE",
  "DELETE",
  "REGENERATE",
]);

export type AiUpdateOperation = z.infer<typeof AiUpdateOperationSchema>;

export const AiUpdateGroupSchema = z.object({
  id: z.string().min(1),
  operation: AiUpdateOperationSchema,
  targetSection: z.string().min(1),
  minimumAdditions: z.number().int().min(1).optional(),
  targetRowIndex: z.number().int().optional(),
  targetKey: z.string().optional(),
  changes: z.unknown(), // delta: newRows array, cell patch, replacement object, etc.
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type AiUpdateGroup = z.infer<typeof AiUpdateGroupSchema>;

export const AiUpdateProposalSchema = z.object({
  proposalId: z.string().min(1),
  syllabusId: z.string().min(1),
  actorId: z.string().min(1),
  baseUpdatedAt: z.string().min(1),
  standardsRevision: z.string().optional(),
  templateHash: z.string().optional(),
  courseHash: z.string().optional(),
  contextHash: z.string().optional(),
  promptVersion: z.string().default("2.0"),
  contractVersion: z.union([z.literal(2), z.literal(3)]).default(2),
  requiresClarification: z.boolean().default(false),
  clarificationPrompt: z.string().nullable().optional(),
  groups: z.array(AiUpdateGroupSchema),
  expiresAt: z.string().optional(),
  createdAt: z.string().optional(),
});

export type AiUpdateProposal = z.infer<typeof AiUpdateProposalSchema>;

export const AiUpdateApplyRequestSchema = z.object({
  groupIds: z.array(z.string().min(1)).optional(),
  rejectedGroupIds: z.array(z.string().min(1)).optional(),
  operationDecisions: z.array(DocumentOperationDecisionSchema).min(1).optional(),
  fieldDecisions: z.array(z.object({
    groupId: z.string().min(1),
    rowIndex: z.number().int().min(0),
    field: z.string().min(1),
    nodeIds: z.array(z.string().min(1)).min(1).max(1000).optional(),
    decision: z.enum(["accept", "reject"]),
  })).min(1).optional(),
});

export type AiUpdateApplyRequest = z.infer<typeof AiUpdateApplyRequestSchema>;

export const AiUpdateReceiptSchema = z.object({
  proposalId: z.string().min(1),
  appliedGroupIds: z.array(z.string()),
  appliedAt: z.string(),
  appliedBy: z.string(),
  diffSummary: z.record(z.string(), z.unknown()).optional(),
});

export type AiUpdateReceipt = z.infer<typeof AiUpdateReceiptSchema>;

export const AiUpdateApplyResponseSchema = z.object({
  message: z.string(),
  syllabusId: z.string(),
  updatedAt: z.string(),
  standardsRevision: z.string().optional(),
  contents: z.record(z.string(), z.unknown()),
  diffSummary: z.record(z.string(), z.unknown()),
  receipt: AiUpdateReceiptSchema,
});

export type AiUpdateApplyResponse = z.infer<typeof AiUpdateApplyResponseSchema>;
