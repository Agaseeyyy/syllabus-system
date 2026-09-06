import type { ProgramOutcome } from "@/shared/types/template";

import type { EditableSyllabusSection } from "./editor";
import type { SyllabusContents } from "./syllabus";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

export type CopilotContext =
  | "framework"
  | "tlm"
  | "requirements"
  | "resources"
  | "unsupported";

export type AICopilotPanelProps = {
  hideHeader?: boolean;
  activeSection?: EditableSyllabusSection;
  selectedProgramOutcomes: ProgramOutcome[];
  fullDraftInstruction: string;
  onFullDraftInstructionChange: (value: string) => void;
  isGeneratingFull: boolean;
  generationProgress?: GenerationProgress | null;
  generationEvents?: GenerationEvent[];
  scopeOptions?: { id: string; label: string; value: string }[];
  selectedSectionIds: string[];
  onSelectedSectionIdsChange: (ids: string[]) => void;
  pendingSectionCount: number;
  onGenerateFullDraft: () => Promise<boolean>;
  onReviewSuggestions: () => void;
  onAcceptAllPending: () => void;

  // --- Chunk 4: Suggested books panel ---
  suggestedBooks?: BookSearchResult[];
  isSuggestingBooks?: boolean;
  suggestBooksError?: string | null;
  bookQuery?: string;
  onBookQueryChange?: (q: string) => void;
  onSearchBooks?: () => void;
  onAddBookToReferences?: (
    book: BookSearchResult,
    style?: import("@/modules/syllabus/utils/book-references").CitationStyle,
  ) => void;
};

export type GenerationProgress = {
  steps: string[];
  done: string[];
  current: string | null;
  total: number;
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
    | "repaired"
    | "aligned"
    | "deduped"
    | "degraded"
    | "done"
    | "failed";
  message: string;
};

export type SyllabusAiSuggestion = {
  mode: "full" | "section" | "segment";
  targetSection?: string;
  suggestion: Partial<SyllabusContents>;
  sources?: { title: string; uri: string }[];
  usedBookLookup?: boolean;
  books?: BookSearchResult[];
};

export type ReplaceContentConfirm = {
  title: string;
  description: string;
  onConfirm: () => void;
};

export type { ProgramOutcome };
