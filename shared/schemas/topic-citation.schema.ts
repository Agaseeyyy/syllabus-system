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

// v5 adds row-level suitability metadata. v2-v4 remain readable: proposals
// created before this contract must still apply unchanged, and none of the new
// fields is required for them.
export const CITATION_MAPPING_VERSION = 5;
export const CITATION_POLICY_VERSION = "topic-citations/v4-policy-verified-web-evidence-12";
export const CitationEvidenceBasisSchema = z.enum(["catalog_title", "catalog_contents", "catalog_description", "catalog_subject", "identified_page", "unidentified_text", "web_record"]);
export const CitationDecisionMethodSchema = z.enum(["direct_phrase", "synonym", "semantic_judgment"]);
export const CitationRowStatusSchema = z.enum(["complete", "partial", "unsupported", "unavailable"]);
export const CitationComponentStatusSchema = z.enum(["supported", "unsupported", "insufficient_evidence", "unavailable"]);

// Draft-stage judgment of what one scheduled content item IS. A source-availability
// decision, never a curriculum decision: no purpose exempts a required subject.
export const CitationContentPurposeSchema = z.enum([
  "academic_instruction", "institutional_administrative", "assessment_review", "milestone_deliverable",
]);

// Source-level review outcome that is NOT coverage. Verified component coverage
// has exactly one representation in this contract — an assignment edge — so a
// suitability verdict structurally cannot close a gap. It is self-contained
// rather than an id into `evidence`: a suitable reading was never selected into
// the row's sources, and `sources`/`evidence` are filtered by bibliography
// selection. The exact retained excerpt it was judged on travels with it.
export const CitationSuitabilityVerdictSchema = z.enum(["suitable_reading", "not_suitable", "unavailable"]);

export const CitationSuitableReadingSchema = z.object({
  sourceId: z.string().min(1), title: z.string().min(1), identityFingerprint: z.string().min(1),
  // Reviewed specificity: which required content item this source falls short
  // on, so a block's unresolved part is named rather than averaged away.
  componentId: z.string().min(1), phrase: z.string().min(1),
  verdict: CitationSuitabilityVerdictSchema,
  evidence: z.object({
    basis: CitationEvidenceBasisSchema, text: z.string().min(1).max(2000),
    locator: z.string().max(8192).nullable(), contentHash: z.string().min(8),
  }).strict().optional(),
  reason: z.string().min(1).max(350),
}).strict();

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

// v6 (no version bump): a week topic may name the authored units that carry an
// explicitly requested instructor concept. Optional and bounded; a mapping
// without it keeps the v5 shape and behavior exactly.
export const CitationRequiredUnitSchema = z.object({
  id: z.string().min(1), text: z.string().min(1),
}).strict();

export const CitationTopicSchema = z.object({
  id: z.string().min(1), text: z.string().min(1), hash: z.string().min(8),
  purpose: CitationContentPurposeSchema.optional(),
  purposeSource: z.enum(["model_annotation", "phrase_fallback", "conflict"]).optional(),
  requiredUnits: z.array(CitationRequiredUnitSchema).max(8).optional(),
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
  // v4 adds explicit non-book snapshots; v5 adds row-level suitability and
  // content-purpose provenance. Stored drafts are not migrated.
  contractVersion: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(CITATION_MAPPING_VERSION)]),
  sourceMembership: z.enum(["bibliography", "weekly"]).optional(),
  rowId: z.string().min(1), rowIndex: z.number().int().min(0),
  topicField: z.string().min(1), topicHash: z.string().min(8), topicText: z.string(),
  classification: z.enum(["instructional", "assessment", "administrative", "ambiguous"]),
  topics: z.array(CitationTopicSchema), sources: z.array(CitationSourceSchema), evidence: z.array(CitationEvidenceSchema),
  assignments: z.array(CitationAssignmentSchema),
  gaps: z.array(z.object({ componentId: z.string().min(1), phrase: z.string().min(1), status: CitationComponentStatusSchema, reason: z.string().min(1),
    // v6: which authored required unit is uncovered. Absent on an ordinary
    // whole-component gap; allowed only on a covered component by the
    // invariant validator, never on an uncovered one.
    unitId: z.string().min(1).optional() }).strict()),
  status: CitationRowStatusSchema, citationCellHash: z.string().min(8), renderedCitations: z.array(z.string()), renderedCell: z.string().optional(),
  policyVersion: z.string().min(1), courseContextHash: z.string().nullable(),
  citationPolicy: CitationPolicySchema.optional(),
  assessmentScope: z.array(z.object({ rowId: z.string().min(1), topicField: z.string().min(1), topicHash: z.string().min(8),
    weekField: z.string().min(1), weekText: z.string(),
  }).strict()).optional(),
  retrievalStatus: z.object({ pathsCompleted: z.number().int().min(0), truncated: z.boolean(), unavailable: z.boolean() }).strict(),
  // Reviewed sources that are worth recommending without proving a component.
  // Metadata only: never rendered into the citation cell, never an assignment.
  suitableReadings: z.array(CitationSuitableReadingSchema).optional(),
  // 1 when the single targeted reference-repair round ran for this row. Counted
  // against the shared request-wide assessment allowance, never reset.
  repairRound: z.number().int().min(0).max(1).optional(),
}).strict();

export type CitationRequest = z.infer<typeof CitationRequestSchema>;
export type CitationPolicy = z.infer<typeof CitationPolicySchema>;
export type CitationSuitableReading = z.infer<typeof CitationSuitableReadingSchema>;
export type CitationContentPurpose = z.infer<typeof CitationContentPurposeSchema>;
export type RowCitationMapping = z.infer<typeof RowCitationMappingSchema>;

// Structured follow-up attached to a proposal whose request was only partly
// fulfilled (handoff §29, §49). A fixed enum, never free text: the client
// renders these exact options and sends the answer back as a new, fully
// re-guarded request. `include_anyway` is the instructor override: the
// instructor knowingly keeps books for which the evidence review found no
// topic support. It is transparent (annotated in metadata/events) and scoped
// (only the books named by the answered clarification may be overridden).
export const ClarificationOptionSchema = z.enum(["exclude", "move_to_additional", "include_anyway"]);

export const ClarificationSchema = z.object({
  kind: z.literal("unsupported_selection"),
  // Requested but not supported by the evidence review.
  bookIds: z.array(z.string().min(1)).min(1),
  // Already cited by the proposal.
  supportedBookIds: z.array(z.string().min(1)),
  reason: z.literal("requested_addition_count_unmet"),
  options: z.array(ClarificationOptionSchema).min(1),
  // Display-only: catalog titles for bookIds, and the requested lines that
  // resolved to no catalog record. Neither is an identity.
  titles: z.record(z.string(), z.string()).optional(),
  lines: z.array(z.string().min(1)).optional(),
  // §79 — where the named books came from. "candidate" means the model
  // attached them with no instructor selection, so the renderer must not call
  // them "selected books". Absent means a genuine instructor selection.
  selectionSource: z.enum(["candidate", "instructor"]).optional(),
  noInstructorSelection: z.boolean().optional(),
}).strict();

export type Clarification = z.infer<typeof ClarificationSchema>;
export type ClarificationOption = z.infer<typeof ClarificationOptionSchema>;
