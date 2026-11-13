import type { Control, Path, UseFormSetValue } from "react-hook-form";
import type { RowCitationMapping } from "@syllabus-system/shared";

import type { EditableLoopSection } from "./editor";
import type { AiOperationReview } from "./ai";

export type ReferenceReview = {
  rowIndex: number;
  status: "needs_review";
  evidenceStatus: "candidate" | "unavailable";
  advisoryVerdict?: "supported" | "partial" | "unsupported" | "unavailable";
  message?: string;
  bookTitle?: string;
  chunkExcerpt?: string;
  sourceUrl?: string | null;
  // Derived from the citation binding contract (citationMappingVersion set).
  // The mapping below is then the full topic/component matrix; this anchor
  // never stands in for the whole row.
  citationMappingVersion?: number;
  rowStatus?: "complete" | "partial" | "unsupported" | "unavailable";
  uncoveredSubtopics?: string[];
};

// One row of the server-owned topic-to-source assignment matrix: which
// component of which topic is covered by which source, on which evidence
// basis, and what is still missing. Rendered as-is; the frontend never infers
// coverage.
export type ReferenceMappingTopic = RowCitationMapping["topics"][number];
export type ReferenceMapping = RowCitationMapping;
export type SelectionSummary = {
  exclusive: boolean;
  applies?: boolean;
  scopeReason?: string;
  books: {
    id: string;
    title: string | null;
    eligibility: string;
    decisions: { rowId: string; topic: string; verdict: string; reason: string | null }[];
    // Optional on recovered/older proposals: final validated uses and their
    // derived status are added by the server from the v5 citation mapping.
    finalStatus?: string;
    uses?: { kind: "weekly" | "reference_list" | "suitable_reading"; rowIndex: number | null; topic: string; role: string; inBibliography: boolean; renderedCitation?: string; section?: string }[];
  }[];
};
import type {
  SyllabusContents,
  SyllabusChoiceCatalog,
  SyllabusLoopRow,
} from "./syllabus";
import type { SyllabusDraftFormValues } from "./wizard";

export type SectionAiBindings = {
  pendingForSection: SyllabusContents[string] | undefined;
  existingForSection: SyllabusContents[string] | undefined;
  isGeneratingThisSection: boolean;
  sectionAiDisabled: boolean;
  sectionAiDisabledHint?: string;
  onAcceptSectionPending: () => void;
  onRejectSectionPending: () => void;
  onReviewFieldPending?: (rowIndex: number, field: string, decision: "accept" | "reject", nodeIds?: string[], operationIds?: string[]) => void;
  authorizedNodeIds?: string[];
  operations?: AiOperationReview[];
  isApplyingSuggestion?: boolean;
  fieldReviewDisabledHint?: string;
  linkedReview?: { acceptLabels: string[]; rejectLabels: string[] };
  reviewWholeField?: boolean;
  reviewedFields?: Record<string, "accept" | "reject">;
  referenceReview?: ReferenceReview[];
  referenceMapping?: ReferenceMapping[];
  selectionSummary?: SelectionSummary;
};

export type SectionControl = Control<SyllabusDraftFormValues>;

export type LoopEditorProps = {
  section: EditableLoopSection;
  control: SectionControl;
};

export type LoopRowsProps = LoopEditorProps & {
  rows: SyllabusLoopRow[];
  choiceCatalogs?: SyllabusChoiceCatalog[];
  choiceDisabled?: boolean;
};

export type SetSyllabusValue = UseFormSetValue<SyllabusDraftFormValues>;

export type SyllabusPath = Path<SyllabusDraftFormValues>;
