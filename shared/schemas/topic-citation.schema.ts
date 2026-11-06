import { z } from "zod";

export const CitationSourceTagSchema = z.enum(["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"]);

// Request constraints are data, not permission to change a document field.
// The server adds writable bibliography keys only after scope authorization.
export const CitationRequestSchema = z.object({
  allowedSourceTags: z.array(CitationSourceTagSchema).min(1),
  excludedBookIds: z.array(z.string().min(1)),
  excludedTitles: z.array(z.string().min(1)),
  yearFloor: z.number().int().min(1000).max(3000).nullable(),
  requestedCount: z.number().int().min(1).max(100).nullable(),
  countMode: z.enum(["add", "replace"]).nullable(),
  generalReadingTitles: z.array(z.string().min(1)).default([]),
}).strict();

export const CitationPolicySchema = CitationRequestSchema.extend({
  writableBibliographyKeys: z.array(z.string().min(1)),
}).strict();

export const CITATION_MAPPING_VERSION = 4;
export const CITATION_POLICY_VERSION = "topic-citations/v4-policy-verified-web-evidence-12";
export const CitationEvidenceBasisSchema = z.enum(["catalog_title", "catalog_contents", "catalog_description", "catalog_subject", "identified_page", "unidentified_text", "web_record"]);
export const CitationDecisionMethodSchema = z.enum(["direct_phrase", "synonym", "semantic_judgment"]);
export const CitationRowStatusSchema = z.enum(["complete", "partial", "unsupported", "unavailable"]);
export const CitationComponentStatusSchema = z.enum(["supported", "unsupported", "insufficient_evidence", "unavailable"]);

export const CitationAssignmentSchema = z.object({
  componentId: z.string().min(1), sourceId: z.string().min(1), evidenceId: z.string().min(1),
  basis: CitationEvidenceBasisSchema, method: CitationDecisionMethodSchema,
  quote: z.string().min(1).max(600).optional(),
}).strict();

const CatalogCitationSourceSchema = z.object({
  kind: z.literal("catalog").optional(),
  sourceId: z.string().min(1), bookId: z.string().min(1), citationId: z.string().min(1).nullable(),
  title: z.string().min(1), identityFingerprint: z.string().min(1),
  role: z.enum(["credited", "general_reading"]), campus: z.boolean(), inBibliography: z.boolean(),
  generalReadingAssessment: z.object({
    evidenceId: z.string().min(1), quote: z.string().min(1).max(600),
    reason: z.string().min(1).max(500), method: z.literal("semantic_judgment"),
  }).strict().optional(),
}).strict();

// Only server-retained readable pages from an explicitly authorized operation
// can enter this branch. A non-book never receives a fabricated catalog ID.
const WebCitationSourceSchema = z.object({
  kind: z.literal("web"), sourceId: z.string().min(1), citationId: z.string().min(1),
  title: z.string().min(1), identityFingerprint: z.string().min(1),
  role: z.literal("credited"), campus: z.literal(false), inBibliography: z.boolean(),
  record: z.object({
    kind: z.literal("web"), refId: z.string().min(1), title: z.string().min(1),
    url: z.string().url().max(8192), retrievedAt: z.string().datetime(),
    content: z.string().min(1).max(18000), contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
}).strict();

export const CitationSourceSchema = z.union([CatalogCitationSourceSchema, WebCitationSourceSchema]);

export const CitationEvidenceSchema = z.object({
  evidenceId: z.string().min(1), sourceId: z.string().min(1), basis: CitationEvidenceBasisSchema,
  contentHash: z.string().min(8), text: z.string().min(1), locator: z.string().max(8192).nullable(),
}).strict();

export const CitationTopicSchema = z.object({
  id: z.string().min(1), text: z.string().min(1), hash: z.string().min(8),
  components: z.array(z.object({
    id: z.string().min(1), phrase: z.string().min(1), inherited: z.boolean().optional(),
    sourceSpan: z.object({ lineIndex: z.number().int().min(0), text: z.string().min(1),
      ranges: z.array(z.object({ start: z.number().int().min(0), end: z.number().int().min(1) }).strict()).optional(),
    }).strict().optional(),
  }).strict()).min(1),
  relationship: z.string().optional(),
}).strict();

export const RowCitationMappingSchema = z.object({
  // v2 is bibliography-only; v3 adds independent weekly catalog membership;
  // v4 adds explicit non-book snapshots. Stored drafts are not migrated.
  contractVersion: z.union([z.literal(2), z.literal(3), z.literal(CITATION_MAPPING_VERSION)]),
  sourceMembership: z.enum(["bibliography", "weekly"]).optional(),
  rowId: z.string().min(1), rowIndex: z.number().int().min(0),
  topicField: z.string().min(1), topicHash: z.string().min(8), topicText: z.string(),
  classification: z.enum(["instructional", "assessment", "administrative", "ambiguous"]),
  topics: z.array(CitationTopicSchema), sources: z.array(CitationSourceSchema), evidence: z.array(CitationEvidenceSchema),
  assignments: z.array(CitationAssignmentSchema),
  gaps: z.array(z.object({ componentId: z.string().min(1), phrase: z.string().min(1), status: CitationComponentStatusSchema, reason: z.string().min(1) }).strict()),
  status: CitationRowStatusSchema, citationCellHash: z.string().min(8), renderedCitations: z.array(z.string()), renderedCell: z.string().optional(),
  policyVersion: z.string().min(1), courseContextHash: z.string().nullable(),
  citationPolicy: CitationPolicySchema.optional(),
  assessmentScope: z.array(z.object({ rowId: z.string().min(1), topicField: z.string().min(1), topicHash: z.string().min(8),
    weekField: z.string().min(1), weekText: z.string(),
  }).strict()).optional(),
  retrievalStatus: z.object({ pathsCompleted: z.number().int().min(0), truncated: z.boolean(), unavailable: z.boolean() }).strict(),
}).strict();

export type CitationRequest = z.infer<typeof CitationRequestSchema>;
export type CitationPolicy = z.infer<typeof CitationPolicySchema>;
export type RowCitationMapping = z.infer<typeof RowCitationMappingSchema>;
