import { isAiCopilotEligibleSection } from "@/modules/syllabus/utils/ai-copilot";
import { existingHasContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";
import { filterSuggestionToAiCopilotEligibleSections } from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import { getScheduleReviewSections } from "../../utils/ai-schedule-review";
import { toSafeHeaderCase } from "@/shared/utils/utils";

import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { ReferenceReview, SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";
import type { AiUpdateProposal, AiOperationReview } from "@/modules/syllabus/types/ai";

export function collectOpenRevisionLogs(comments?: ActivityLog[]): ActivityLog[] {
  if (!comments) return [];
  return comments.filter((log) => {
    const isResolved =
      Boolean(log.resolvedById) ||
      comments.some(
        (other) => other.action === "REVISION_RESOLVED" && other.resolvedById === log.id
      );
    return !isResolved && Boolean(log.note || log.sectionPath);
  });
}

export function filterSectionComments(
  openLogs: ActivityLog[],
  id?: string,
  name?: string,
): ActivityLog[] {
  if (!id || openLogs.length === 0) return [];
  const sId = String(id).toLowerCase().trim();
  const sName = name ? String(name).toLowerCase().trim() : "";
  return openLogs.filter((log) => {
    if (!log.sectionPath) return false;
    const target = String(log.sectionPath).toLowerCase().trim();
    return target === sId || target === sName || sId.includes(target) || target.includes(sId);
  });
}

export interface SectionAiSource {
  pendingAiByKey?: Record<string, unknown>;
  currentContents?: SyllabusContents;
  poCount?: number;
  onAcceptPendingKey?: (key: string, fieldDecision?: { rowIndex: number; field: string; nodeIds?: string[]; operationIds?: string[]; decision: "accept" | "reject" }) => void;
  onRejectPendingKey?: (key: string) => void;
  isApplyingSuggestion?: boolean;
  proposal?: AiUpdateProposal | null;
  isGenerating?: boolean;
  sections?: readonly EditableSyllabusSection[];
}

export function buildSectionAiBindings(
  section: EditableSyllabusSection,
  source: SectionAiSource,
): SectionAiBindings | undefined {
  const {
    pendingAiByKey,
    currentContents,
    poCount,
    onAcceptPendingKey,
    onRejectPendingKey,
  } = source;
  if (!pendingAiByKey || !currentContents || poCount === undefined) return undefined;
  if (!isAiCopilotEligibleSection(section)) return undefined;
  const pending = filterSuggestionToAiCopilotEligibleSections(pendingAiByKey as Partial<SyllabusContents>, [section], currentContents)[section.id] as unknown;
  const existing = currentContents[section.id];
  const hasExisting = existingHasContent(existing as never) ? (existing as never) : undefined;
  const groups = source.proposal?.groups.filter(group => group.targetSection === section.id) ?? [];
  const linked = getScheduleReviewSections(source.proposal, section.id, Object.keys(pendingAiByKey));
  const label = (key: string) => source.sections?.find(entry => entry.id === key)?.label ?? toSafeHeaderCase(key.replaceAll("_", " "));
  const scheduled = groups.some(group => group.metadata?.scheduleBundle);
  const reviewWholeField = groups.length === 1 && (groups[0].authorization?.mode === "section_text" ||
    groups[0].operation === "REGENERATE" && !groups[0].authorization && typeof groups[0].changes === "string");
  const reviewAtomicField = reviewWholeField && Boolean(groups[0].authorization?.plannedWrites?.length);
  const canReviewFields = groups.length === 1 && (["REFINE", "REGENERATE"].includes(groups[0].operation) || reviewWholeField);
  return {
    pendingForSection: pending as unknown as string & never[],
    existingForSection: hasExisting as unknown as string & never[],
    isGeneratingThisSection: false,
    sectionAiDisabled:
      (section.kind === "variable" && section.readOnly) || poCount === 0,
    sectionAiDisabledHint:
      section.kind === "variable" && section.readOnly
        ? "This field is fixed by the template."
        : poCount === 0
          ? "Select at least one program outcome to use AI generation."
          : undefined,
    onAcceptSectionPending: () => onAcceptPendingKey?.(section.id),
    onRejectSectionPending: () => onRejectPendingKey?.(section.id),
    // Planned scalar values are verified as a whole; paragraph/cell choices
    // would create a hybrid that the saved authorization does not permit.
    onReviewFieldPending: reviewAtomicField || scheduled ? undefined : (rowIndex, field, decision, nodeIds, operationIds) => onAcceptPendingKey?.(section.id, { rowIndex, field, decision, nodeIds, operationIds }),
    linkedReview: linked ? { acceptLabels: linked.accept.map(label), rejectLabels: linked.reject.map(label) } : undefined,
    reviewWholeField,
    fieldReviewDisabledHint: !source.proposal ? source.isGenerating
      ? "Field review is available when generation finishes."
      : "This result has no saved review proposal. Generate it again to review fields."
      : scheduled ? "Review the scheduled table and its linked changes together."
        : !canReviewFields ? "These changes must be reviewed together as a section." : undefined,
    authorizedNodeIds: ((groups[0]?.changes as { edits?: { nodeId: string }[] } | undefined)?.edits ?? []).map(edit => edit.nodeId),
    operations: groups[0]?.metadata?.operations as AiOperationReview[] | undefined,
    reviewedFields: groups[0]?.metadata?.fieldReview as Record<string, "accept" | "reject"> | undefined,
    referenceReview: groups[0]?.metadata?.referenceReview as ReferenceReview[] | undefined,
    referenceMapping: groups[0]?.metadata?.referenceMapping as SectionAiBindings["referenceMapping"],
    selectionSummary: groups[0]?.metadata?.selectionSummary as SectionAiBindings["selectionSummary"],
    isApplyingSuggestion: source.isApplyingSuggestion,
  } as SectionAiBindings;
}
