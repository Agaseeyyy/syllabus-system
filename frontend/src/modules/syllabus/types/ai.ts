import type { ReactNode } from "react";
import type { Clarification, ClarificationOption } from "@syllabus-system/shared";
import type { ProgramOutcome } from "@/shared/types/template";

import type { EditableSyllabusSection } from "./editor";
import type { SyllabusContents } from "./syllabus";
import type { BookSearchResult, BookSourceTag } from "@/modules/syllabus/data/search-books";

export type ScheduleCoverage = {
  coveredThrough: number;
  termWeeks: number;
  coveredWeeks: number;
  missingWeeks: number[];
  gaps: number[];
  overTerm: boolean;
};

export type ScheduleFitRequest = {
  kind: "schedule_fit";
  termWeeks: number;
  /** Ask the deterministic fit to move existing CARE rows to the institutional weeks. */
  normalizeCare?: boolean;
};

// Rows the related section still describes differently, offered as their own
// approved write. Rows are addressed by week span: related sections are not
// guaranteed to carry stable row IDs at all.
export type LinkedUpdateFinding = {
  action: "update_detail" | "update_summary" | "rename_mention";
  sourceSection: string;
  sourceLabel: string;
  sourceWeeks?: string[];
  targetSection: string;
  targetLabel: string;
  rows: { label: string; topic: string }[];
  splitRows?: { label: string; topic: string }[];
};

export type LinkedUpdateRequest = {
  kind: "linked_update";
  targetSection: string;
  labels: string[];
  sourceSection?: string;
  sourceWeeks?: string[];
  renames?: { from: string; to: string }[];
};

export type CopilotStructuredRequest = ScheduleFitRequest | LinkedUpdateRequest;

/**
 * §151 — one row of the consolidated per-week override question. The backend
 * derives it from the proposal's own evidence review, never from the request.
 */
export type SelectedBookOverrideTarget = {
  rowIndex: number;
  week: string;
  bookIds: string[];
  titles: Record<string, string>;
};

export type SelectedBookOverrideAnswer = {
  rowIndex: number;
  bookIds: string[];
  option: ClarificationOption;
  resolvedAt?: string | null;
};

export type CopilotGenerateOptions = {
  structuredRequest?: CopilotStructuredRequest;
  ignoreSelection?: boolean;
  /** Force an explicit bounded segment scope (§50/§85/§107). */
  includeKeys?: string[];
  /** Override the catalog selection for one follow-up request (handoff §29). */
  selectedBookIds?: string[];
  /** §151: the exact answered target an include_anyway request may override. */
  overrideTarget?: Pick<SelectedBookOverrideTarget, "rowIndex" | "bookIds" | "week">;
};

// ---------------------------------------------------------------------------
// PROMPT-ONLY (terminal-level) clarification descriptor — handoff §50.
//
// This is the OTHER clarification class: it fires BEFORE any proposal exists,
// when the request itself conflicts with the mode/selection. The backend
// attaches it to the 422 AppError at the two pre-proposal guards in
// ai.service.js and plumbs it through jobStore.publicView into the FAILED poll
// payload. It is deliberately a frontend-local type: the backend is plain
// CommonJS with no type consumer, and the Clarification card schema (the
// proposal-based class) stays at exactly three options. Absent/unknown kind
// renders the plain alert text exactly as before (backward compatible).
// ---------------------------------------------------------------------------
export type TerminalClarificationKind =
  | "full_mode_conflict"
  | "scope_conflict"
  | "section_choice"
  | "locked_field"
  | "read_only_metadata"
  | "out_of_range"
  | "unmapped_target"
  | "ambiguous_target";

export type FullModeConflictAction = {
  type: "full_mode_conflict";
  /** Bounded section keys the classifier routed to for a full-mode request. */
  routedKeys: string[];
  /** The original instruction, so both rerun variants can be seeded. */
  instruction: string | null;
};

export type ScopeConflictAction = {
  type: "scope_conflict";
  /** Sections the request targets (outside the current selection). */
  requestedKeys: string[];
  /** Sections selected at the time of the conflict. */
  currentSelection: string[];
};

/**
 * §73: a named week that exists in more than one mapped section. The backend
 * sends the candidate keys + human labels and the original instruction; each
 * button reruns that instruction bounded to exactly one chosen section.
 */
export type SectionChoiceAction = {
  type: "section_choice";
  instruction: string | null;
  options: Array<{ key: string; label: string; recommended?: boolean }>;
  message?: string;
};

/**
 * Managed-target refusals are PROMPT-ONLY: the backend sends a kind and an
 * explanatory action object, and the terminal renders the message as plain
 * text. No choice card or rerun is offered, because the target is not editable
 * from the syllabus.
 */
export type PlainClarificationAction = {
  type: "locked_field" | "read_only_metadata" | "out_of_range" | "unmapped_target" | "ambiguous_target";
  entityKind?: string | null;
  metadataField?: string | null;
  ordinal?: number | null;
  rowCount?: number | null;
  phrase?: string | null;
  candidates?: Array<{ key: string; label: string; field?: string | null }>;
};

export type TerminalClarificationAction =
  | FullModeConflictAction
  | ScopeConflictAction
  | SectionChoiceAction
  | PlainClarificationAction;

export type TerminalClarification = {
  kind: TerminalClarificationKind;
  action: TerminalClarificationAction;
};

/** A resolved choice: the intent is what the rerun semantics dispatch on. */
export type TerminalClarificationChoice =
  | { kind: "full_mode_conflict"; intent: "narrow" | "full"; action: FullModeConflictAction }
  | { kind: "scope_conflict"; intent: "change_selection" | "add_to_selection"; action: ScopeConflictAction }
  | { kind: "section_choice"; intent: "select_section"; action: SectionChoiceAction; optionKey: string };

// Structured follow-up carried on a proposal whose weekly citation request was
// only partly fulfilled. Its shape and closed option enum come from the shared
// schema (handoff §39); never re-declare the values here.
export type AiClarification = Clarification & {
  /** §151 — present only on a consolidated per-week override question. */
  targets?: SelectedBookOverrideTarget[];
  answers?: SelectedBookOverrideAnswer[];
};

export type CopilotWarning = {
  id: "schedule" | "empty_fields" | "topic_sdgs" | "references" | "annotations";
  title: string;
  detail: string;
  /**
   * `sections` carries the affected section keys (loop/variable `name`s) for
   * the empty-fields warning, so its action can run as a bounded multi-section
   * generation instead of an Auto-scoped prompt that asks `section_choice`.
   */
  action?: { label: string; instruction: string; request?: CopilotStructuredRequest; sections?: string[] };
};
import type { DocumentOperation } from "@syllabus-system/shared";

export type AiReviewAddress = { rowId: string | null; field: string | null; path: number[] | null };
export type AiOperationReview = Pick<DocumentOperation, "id" | "kind" | "instruction" | "dependsOn"> & {
  location?: { before: AiReviewAddress | null; after: AiReviewAddress | null };
};

export type CopilotContext =
  | "framework"
  | "tlm"
  | "requirements"
  | "resources"
  | "unsupported";

export type AiUpdateOperation =
  | "APPEND"
  | "REFINE"
  | "REPLACE"
  | "DELETE"
  | "REGENERATE";

export type AiUpdateGroup = {
  // Review contract for this group; a proposal may merge both engines, so the
  // decision shape follows the group rather than the proposal-wide value.
  contractVersion?: 2 | 3;
  id: string;
  operation: AiUpdateOperation;
  targetSection: string;
  minimumAdditions?: number;
  targetRowIndex?: number;
  targetKey?: string;
  changes: unknown;
  authorization?: { mode: string; plannedWrites?: readonly { fieldKey: string; rowId: string | null }[] };
  metadata?: Record<string, unknown>;
};

export type AiFieldDecision = {
  groupId: string;
  rowIndex: number;
  field: string;
  nodeIds?: string[];
  decision: "accept" | "reject";
};

export type AiUpdateProposal = {
  proposalId: string;
  syllabusId: string;
  actorId: string;
  baseUpdatedAt: string;
  standardsRevision?: string;
  templateHash?: string;
  courseHash?: string;
  contextHash?: string;
  promptVersion?: string;
  contractVersion: 2 | 3;
  requiresClarification: boolean;
  clarificationPrompt?: string | null;
  // Parts of the instructor's request the server could not deliver. The review
  // is complete for what it covers and incomplete for these, and says so.
  unfulfilledFacets?: AiUnfulfilledFacet[];
  // Structured question for a partially fulfilled request (handoff §29).
  clarification?: AiClarification;
  groups: AiUpdateGroup[];
  expiresAt?: string;
  createdAt?: string;
};

export type AiUnfulfilledFacet = {
  phase: string;
  sections: string[];
  reason: string;
};

export type AiUpdateReceipt = {
  proposalId: string;
  appliedGroupIds: string[];
  appliedAt: string;
  appliedBy: string;
  diffSummary?: Record<string, unknown>;
};

export type AICopilotPanelProps = {
  hideHeader?: boolean;
  courseSdgSuggestions?: ReactNode;
  activeSection?: EditableSyllabusSection;
  selectedProgramOutcomes: ProgramOutcome[];
  fullDraftInstruction: string;
  onFullDraftInstructionChange: (value: string) => void;
  isGeneratingFull: boolean;
  generationProgress?: GenerationProgress | null;
  generationTiming?: GenerationTiming | null;
  generationEvents?: GenerationEvent[];
  scopeOptions?: { id: string; label: string; value: string }[];
  selectedSectionIds: string[];
  onSelectedSectionIdsChange: (ids: string[]) => void;
  pendingSectionCount: number;
  onGenerateFullDraft: (instruction?: string, options?: CopilotGenerateOptions) => Promise<boolean>;
  latestRequest?: string | null;
  onReviewSuggestions: () => void;
  onAcceptAllPending: () => void;
  clarificationPrompt?: string | null;
  /** PROMPT-ONLY terminal clarification descriptor (handoff §50). */
  terminalClarification?: TerminalClarification | null;
  onResolveTerminalClarification?: (choice: TerminalClarificationChoice) => void;
  unfulfilledFacets?: AiUnfulfilledFacet[];
  clarification?: AiClarification;
  resolvedClarificationKeys?: string[];
  /** Resolve the question locally (exclude) or send a new targeted request. */
  onAnswerClarification?: (option: ClarificationOption, bookIds: string[]) => void;
  /** §151 — a consolidated per-week question replaces the single card. */
  selectedBookOverride?: AiClarification;
  resolvedOverrideKeys?: string[];
  onAnswerSelectedBookOverride?: (option: ClarificationOption, target: SelectedBookOverrideTarget) => void;
  /** Navigation only: reveal the target row in the draft; never resolves the question. */
  onViewSelectedBookTarget?: (target: SelectedBookOverrideTarget) => void;
  failureMessage?: string | null;
  reasonCode?: string | null;
  onDismissClarification?: () => void;
  draftWarnings?: CopilotWarning[];
  /** Explicit, opt-in "Annotate draft" action (never automatic). */
  onAnnotateDraft?: () => void;
  isAnnotating?: boolean;
  /** ANNOTATION_AI_ENABLED is off: the action is shown, greyed out. */
  annotateDisabled?: boolean;
  linkedUpdates?: LinkedUpdateFinding[];
  onDismissLinkedUpdate?: (finding: LinkedUpdateFinding) => void;

  // --- Chunk 4: Suggested books panel ---
  suggestedBooks?: BookSearchResult[];
  isSuggestingBooks?: boolean;
  suggestBooksError?: string | null;
  bookQuery?: string;
  onBookQueryChange?: (q: string) => void;
  onSearchBooks?: () => void;
  /** Catalog filter; empty means every source. */
  sourceFilter?: BookSourceTag[];
  onSourceFilterChange?: (tags: BookSourceTag[]) => void;

  // --- Catalog multi-selection and generation targets ---
  checkedBookIds?: string[];
  onToggleCheckedBook?: (book: BookSearchResult) => void;
  onToggleCheckAll?: () => void;
  /** Add the selected books as sources for this draft. */
  onAddCheckedBooks?: () => void;
  targetBooks?: BookSearchResult[];
  onRemoveTargetBook?: (book: BookSearchResult) => void;
  onClearTargetBooks?: () => void;
  exclusiveBooks?: boolean;
  onExclusiveBooksChange?: (value: boolean) => void;
  isBookChecked?: (book: BookSearchResult) => boolean;
};

export type GenerationPhaseTiming = {
  name: string;
  startedAt: string | null;
  endedAt: string | null;
  ms: number;
  route?: string;
  units?: number;
  status?: string;
};

export type GenerationTiming = {
  createdAt?: number;
  startedAt?: number;
  updatedAt?: number;
  serverNow?: number;
  phases?: GenerationPhaseTiming[];
};

export type GenerationProgress = {
  steps: string[];
  done: string[];
  current: string | null;
  total: number;
  /** Optional narration for the active step only; null clears stale work. */
  detail?: string | null;
  /** Bounded per-step narration history so completed steps stay inspectable. */
  detailHistory?: Array<{ step: string; detail: string }>;
};

// One pipeline decision event from the backend job history — what the
// generator did and why, streamed to the AI panel timeline.
export type GenerationEvent = {
  at: string; // ISO timestamp
  type:
    | "guard_flagged"
    | "guard_rejected"
    | "chunk_done"
    | "grounding_gap"
    | "citation_selection"
    | "repaired"
    | "aligned"
    | "deduped"
    | "degraded"
    | "no_changes"
    | "policy_clauses_present"
    | "policy_clauses_repaired"
    | "policy_clause_missing"
    | "policy_bleed"
    | "policy_bleed_repaired"
    | "policy_bleed_exempt"
    | "policy_clause_unmarked"
    | "done"
    | "failed";
  message: string;
};

export type SyllabusAiSuggestion = {
  noChanges?: boolean;
  message?: string;
  standardsRevision?: string;
  mode: "full" | "section" | "segment";
  targetSection?: string;
  suggestion: Partial<SyllabusContents>;
  sources?: { title: string; uri: string }[];
  usedBookLookup?: boolean;
  books?: BookSearchResult[];
  proposal?: AiUpdateProposal;
  requiresClarification?: boolean;
  clarificationPrompt?: string | null;
  linkedUpdates?: LinkedUpdateFinding[];
};

export type ReplaceContentConfirm = {
  title: string;
  description: string;
  onConfirm: () => void;
};

export type { ProgramOutcome };
