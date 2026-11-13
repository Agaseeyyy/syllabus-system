"use client";

import { useState, type ReactNode, type CSSProperties } from "react";
import { richTextReviewUnits } from "@syllabus-system/shared";
import { Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { FocusCardStepper } from "@/shared/components/workspace/focus-card-stepper";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { fixedLoopEntryLabel } from "@/shared/utils/section-pagination";
import { getRowCompletedCount } from "@/modules/syllabus/utils/syllabus-section";
import {
  anchorCellText,
  AnchorContextBlock,
  deriveIndicatorCode,
  AiFieldDiff,
  FieldText,
  isRemovedRow,
} from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import { SectionAiDiffGrid } from "@/modules/syllabus/components/editor/section-ai-diff-grid";
import { RichTextAiDiff } from "./rich-text-ai-diff";
import {
  nonEmptyValues,
  primaryLoopCellText,
  type LoopPreviewColumn,
} from "@/modules/syllabus/utils/ai-suggestion-preview";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { AiOperationReview, AiReviewAddress } from "@/modules/syllabus/types/ai";
import type { ReferenceMapping, ReferenceReview, SelectionSummary } from "@/modules/syllabus/types/syllabus-section";
import { hasAiContentChanges } from "@/modules/syllabus/utils/ai-field-content";

export type { LoopPreviewColumn };

// Stable, human-facing labels for the server's derived book outcome. Older
// proposals without a status simply omit this line.
function selectionOutcomeLabel(status: string): string {
  switch (status) {
    case "cited_weekly": return "cited in a weekly plan";
    case "in_reference_list": return "listed in the reference section";
    case "supported_not_installed": return "supported by evidence but not installed as a citation";
    case "suitable_reading": return "suggested as background reading";
    case "refused": return "assessed and refused";
    case "out_of_scope": return "not applicable to this edit";
    case "no_weekly_assessment": return "no weekly assessment recorded";
    case "not_found": return "not found in the catalog";
    case "policy_excluded": return "excluded by the request policy";
    case "limit_exceeded": return "not considered: selection limit reached";
    default: return status.replaceAll("_", " ");
  }
}

export type SectionAiDiffProps = {
  reviewFormatting?: boolean;
  operations?: AiOperationReview[];
  renderOperationReview?: (before: AiReviewAddress | null, after: AiReviewAddress | null) => ReactNode;
  section: EditableSyllabusSection;
  pending: string | SyllabusLoopRow[];
  existing?: string | SyllabusLoopRow[];
  /** Editable (unlocked) columns — the only cells AI suggestions may change. */
  loopPreviewColumns?: LoopPreviewColumn[];
  /** Locked anchor columns (e.g. outcome texts) shown as neutral row context, never diffed. */
  anchorColumns?: LoopPreviewColumn[];
  onAccept: () => void;
  onReject: () => void;
  onReviewField?: (rowIndex: number, field: string, decision: "accept" | "reject", nodeIds?: string[], operationIds?: string[]) => void;
  disabled?: boolean;
  fieldReviewDisabledHint?: string;
  linkedReview?: { acceptLabels: string[]; rejectLabels: string[] };
  reviewWholeField?: boolean;
  reviewedFields?: Record<string, "accept" | "reject">;
  referenceReview?: ReferenceReview[];
  referenceMapping?: ReferenceMapping[];
  selectionSummary?: SelectionSummary;
  authorizedNodeIds?: string[];
  viewMode?: "stepper" | "grid";
  onViewModeChange?: (mode: "stepper" | "grid") => void;
};

export function SectionAiDiff(props: SectionAiDiffProps) {
  if (!props.operations?.length && !hasAiContentChanges(props.existing, props.pending,
    props.loopPreviewColumns?.map(column => column.name), props.reviewFormatting ?? true)) return null;
  if (!props.operations?.length) return <>
    {props.linkedReview && <Alert role="note">
      <AlertTitle>Review linked sections together</AlertTitle>
      <AlertDescription>
        <div className="grid gap-2">
          <span>Accept or reject {props.linkedReview.rejectLabels.join(" and ")} together.</span>
          {props.linkedReview.acceptLabels.length > props.linkedReview.rejectLabels.length &&
            <span>Accepting also applies these pending sections from the same draft: {props.linkedReview.acceptLabels.filter(label => !props.linkedReview!.rejectLabels.includes(label)).join(", ")}.</span>}
        </div>
      </AlertDescription>
    </Alert>}
    <SectionContentDiff {...props} />
  </>;
  let existing = props.existing;
  let pending = props.pending;
  if (Array.isArray(existing) && Array.isArray(pending) && existing.every(row => row._rowId) && pending.every(row => row._rowId)) {
    const originals = new Map(existing.map(row => [row._rowId, row]));
    const retained = new Set(pending.map(row => row._rowId));
    const removed = existing.filter(row => !retained.has(row._rowId));
    existing = [...pending.map(row => originals.get(row._rowId) ?? {}), ...removed];
    pending = [...pending, ...removed.map(() => ({}))];
  }
  const renderReview = (before: AiReviewAddress | null, after: AiReviewAddress | null) => {
    const operations = props.operations!.filter(operation => {
      const location = operation.location;
      const target = location?.after ?? location?.before;
      const rendered = location?.after ? after : before;
      return target && rendered && (target.rowId && rendered.rowId
        ? target.rowId === rendered.rowId && target.field === rendered.field
        : JSON.stringify(target) === JSON.stringify(rendered));
    });
    if (!operations.length) return null;
    const pendingOperations = operations.filter(operation => !props.reviewedFields?.[JSON.stringify([0, operation.id])]);
    const kinds = [...new Set(operations.map(operation => operation.kind))];
    // A whole-row address carries no field and no rich-text path.
    const isRowLevel = operations.every(operation => {
      const target = operation.location?.after ?? operation.location?.before;
      return target && target.field == null && target.path == null;
    });
    const deletesRow = isRowLevel && kinds.length === 1 && kinds[0] === "delete_rows";
    // A deleted row still renders its content, so an "Accept edit" chip reads as
    // an unchanged row and the reviewer cannot tell that accepting removes it.
    const [acceptLabel, rejectLabel] = deletesRow ? ["Delete row", "Keep row"]
      : pendingOperations.length > 1 ? ["Accept edits", "Reject edits"] : ["Accept edit", "Reject edit"];
    const review = (decision: "accept" | "reject") => {
      if (pendingOperations.length === 1) props.onReviewField?.(0, pendingOperations[0].id, decision);
      else if (pendingOperations.length) props.onReviewField?.(0, pendingOperations[0].id, decision, undefined, pendingOperations.map(operation => operation.id));
    };
    return <div className="flex flex-col gap-2 pt-2" data-operation-review>
      {deletesRow && operations[0].instruction && <p className="text-xs text-muted-foreground">{operations[0].instruction}</p>}
      {operations.map(operation => {
        const decision = props.reviewedFields?.[JSON.stringify([0, operation.id])];
        return decision ? <Badge key={operation.id} variant="outline">{decision === "accept" ? "Accepted" : "Rejected"}</Badge> : null;
      })}
      {pendingOperations.length > 0 && <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="soft-success" disabled={props.disabled || !!props.fieldReviewDisabledHint} onClick={() => review("accept")}><Check data-icon="inline-start" />{acceptLabel}</Button>
        <Button size="sm" variant="quiet-destructive" disabled={props.disabled || !!props.fieldReviewDisabledHint} onClick={() => review("reject")}><X data-icon="inline-start" />{rejectLabel}</Button>
      </div>}
    </div>;
  };
  return <SectionContentDiff {...props} reviewFormatting existing={existing} pending={pending} onReviewField={undefined} renderOperationReview={renderReview} />;
}

function SectionContentDiff({
  reviewFormatting = true,
  renderOperationReview,
  section,
  pending,
  existing,
  loopPreviewColumns,
  anchorColumns,
  onAccept,
  onReject,
  onReviewField,
  disabled,
  fieldReviewDisabledHint,
  reviewWholeField,
  reviewedFields,
  referenceReview,
  referenceMapping,
  selectionSummary,
  authorizedNodeIds,
  viewMode,
  onViewModeChange,
  linkedReview,
}: SectionAiDiffProps) {
  const pendingRows = Array.isArray(pending) ? pending : [];
  const existingRows = Array.isArray(existing) ? existing : [];
  const multiColumn = pendingRows.length > 0 && (!isSingleColumn(pendingRows, loopPreviewColumns) || (anchorColumns?.length ?? 0) > 1);
  const [rowIndex, setRowIndex] = useState(0);
  const [internalViewMode, setInternalViewMode] = useState<"stepper" | "grid">("stepper");
  const activeViewMode = viewMode ?? internalViewMode;
  const handleViewModeChange = onViewModeChange ?? setInternalViewMode;

  const rowCount = Math.max(pendingRows.length, existingRows.length);
  const safeIndex = rowCount > 0 ? Math.min(rowIndex, rowCount - 1) : 0;
  const selectionSummaryPanel = selectionSummary?.books?.length ? <details className="text-sm">
    <summary className="cursor-pointer font-medium">Selected source assessment</summary>
    <p className="mt-1 text-muted-foreground">These are proposed results, not applied changes. A support decision does not guarantee a citation.</p>
    <ul className="mt-2 space-y-2">{selectionSummary.books.map(book => <li key={book.id}>
      <span className="font-medium">{book.title ?? book.id}</span>: {book.eligibility === "not_found" ? "Not found in the catalog" : book.eligibility === "limit_exceeded" ? "Not considered: selection limit reached" : book.eligibility === "policy_excluded" ? "Excluded by the request's catalog or year policy" : book.eligibility === "out_of_scope" ? "Not used: no citation section in this edit" : book.decisions.length ? `${book.decisions.length} assessment(s)` : "No weekly assessment recorded"}
      {book.finalStatus && <span className="ml-1 text-muted-foreground">Outcome: {selectionOutcomeLabel(book.finalStatus)}.</span>}
      {book.uses && book.uses.length > 0 && <ul className="ml-4 list-disc">{book.uses.map((use, index) => <li key={index}>
        {use.kind === "weekly" ? `Cited in week row ${Number.isInteger(use.rowIndex) ? (use.rowIndex ?? 0) + 1 : "?"}${use.inBibliography ? ", also listed in references" : ""}` : use.kind === "reference_list" ? "Listed in the reference section" : "Suggested as background reading"}
      </li>)}</ul>}
      {book.decisions.length > 0 && <ul className="ml-4 list-disc">{book.decisions.map((decision, index) => <li key={`${decision.rowId}-${index}`}>{decision.topic}: {decision.verdict}{decision.reason ? ` (${decision.reason.replaceAll("_", " ")})` : ""}</li>)}</ul>}
    </li>)}</ul>
  </details> : null;
  const reviewFieldHint = fieldReviewDisabledHint;
  const reviewField = onReviewField;
  const reviewCell = (index: number, field: string, includeRow = false) => {
    const before = typeof existingRows[index]?._rowId === "string" ? existingRows[index]._rowId as string : null;
    const after = typeof pendingRows[index]?._rowId === "string" ? pendingRows[index]._rowId as string : null;
    return <>{renderOperationReview?.(before ? { rowId: before, field, path: [] } : null, after ? { rowId: after, field, path: [] } : null)}
      {includeRow && renderOperationReview?.(before ? { rowId: before, field: null, path: null } : null, after ? { rowId: after, field: null, path: null } : null)}</>;
  };

  // 1. Generic variable richText diff: wrapped inside FieldCard by parent
  if (typeof pending === "string") {
    const hasExistingString = typeof existing === "string" && existing.trim().length > 0;
    if (reviewWholeField && !richTextReviewUnits(pending).length) return <>
      <AiFieldDiff
        current={hasExistingString ? existing as string : ""} suggested={pending} reviewFormatting
        disabled={disabled} disabledHint={fieldReviewDisabledHint}
        reviewed={reviewedFields?.[JSON.stringify([0, section.id])]}
        onAccept={onReviewField ? () => onReviewField(0, section.id, "accept") : undefined}
        onReject={onReviewField ? () => onReviewField(0, section.id, "reject") : undefined} />
      {selectionSummaryPanel}
    </>;
    return (
      <>
        <div className="flex flex-col gap-2 pt-0.5">
          <RichTextAiDiff current={hasExistingString ? existing as string : ""} suggested={pending}
            reviewGenerated={reviewWholeField}
            wholeFieldKey={section.id}
            reviewFormatting={reviewFormatting}
            disabled={disabled} disabledHint={fieldReviewDisabledHint} reviewedFields={reviewedFields}
            renderReview={renderOperationReview ? (before, after) => renderOperationReview(before ? { rowId: null, field: null, path: before } : null, after ? { rowId: null, field: null, path: after } : null) : undefined}
            authorizedNodeIds={authorizedNodeIds}
            onReview={onReviewField ? (key, nodeIds, decision) => onReviewField(0, key, decision, nodeIds) : undefined} />
        </div>
        {selectionSummaryPanel}
      </>
    );
  }

  // 2. Single-column loop rows (e.g. OBE rows, list loops)
  if (Array.isArray(pending) && !multiColumn) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">{section.label}</span>
            <Badge variant="outline" size="sm">
              {pendingRows.length} {pendingRows.length === 1 ? "row" : "rows"}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="soft-success"
              onClick={onAccept}
              disabled={disabled}
              className="cursor-pointer"
              title={linkedReview ? "Apply all listed linked sections" : "Accept suggestion"}
            >
              <Check className="size-3.5" />
              <span>{linkedReview ? `Accept linked sections (${linkedReview.acceptLabels.length})` : "Accept section"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="quiet-destructive"
              onClick={onReject}
              disabled={disabled}
              className="cursor-pointer"
              title={linkedReview ? "Reject the linked schedule changes" : "Reject suggestion"}
            >
              <X className="size-3.5" />
              <span>{linkedReview ? `Reject linked sections (${linkedReview.rejectLabels.length})` : "Reject section"}</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {pendingRows.map((row, index) => {
            const existingText = existingRows[index]
              ? primaryLoopCellText(existingRows[index], loopPreviewColumns)
              : undefined;
            const suggestedText = primaryLoopCellText(row, loopPreviewColumns);
            const anchorText = anchorCellText(existingRows[index], anchorColumns);
            return (
              <div
                key={index}
                className="flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 shadow-2xs"
              >
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <span className="text-xs font-semibold text-foreground">Row {index + 1}</span>
                  {anchorText ? (
                    <div className="min-w-0 max-w-xs overflow-hidden text-right text-xs text-muted-foreground [&_p]:m-0 [&_p]:truncate">
                      <FieldText value={anchorText} />
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-col gap-2 pt-0.5">
                  <AiFieldDiff
                    reviewFormatting={reviewFormatting}
                    current={existingText ?? ""}
                    suggested={suggestedText}
                    disabled={disabled}
                    disabledHint={reviewFieldHint}
                    reviewed={loopPreviewColumns?.[0] ? reviewedFields?.[JSON.stringify([index, loopPreviewColumns[0].name])] : undefined}
                    onAccept={reviewField && loopPreviewColumns?.[0] ? () => reviewField(index, loopPreviewColumns[0].name, "accept") : undefined}
                    onReject={reviewField && loopPreviewColumns?.[0] ? () => reviewField(index, loopPreviewColumns[0].name, "reject") : undefined}
                    code={deriveIndicatorCode(anchorText)}
                  />
                  {reviewCell(index, loopPreviewColumns?.[0]?.name ?? "", true)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. Multi-column loop rows (e.g. Course Requirements, Course Outline, Learning Plan)
  const suggestedRow = pendingRows[safeIndex];
  const existingRow = existingRows[safeIndex];
  const rowAnchorText = anchorCellText(existingRow, anchorColumns);
  const rowRemoved = isRemovedRow(suggestedRow);

  return (
    <div className="flex flex-col gap-3">
      <FocusCardStepper
        viewMode={activeViewMode}
        onViewModeChange={handleViewModeChange}
        activeIndex={safeIndex}
        totalCount={rowCount}
        onNavigate={(idx) => setRowIndex(idx)}
        canAddRow={false}
        canRemoveRow={false}
        entryLabel={
          activeViewMode === "grid"
            ? `All rows · ${rowCount} rows`
            : fixedLoopEntryLabel(section.id, safeIndex)
        }
        statsBadge={
          section.kind === "loop" ? (
            <Badge variant="outline" size="sm">
              {activeViewMode === "grid"
                ? `${rowCount} rows`
                : `${getRowCompletedCount(section, suggestedRow, undefined, safeIndex)}/${Object.keys(suggestedRow ?? {}).length} fields`}
            </Badge>
          ) : null
        }
        extraControls={
          <div className="flex flex-wrap items-center gap-1.5 ml-auto sm:ml-0">
            <Button
              type="button"
              size="sm"
              variant="soft-success"
              onClick={onAccept}
              disabled={disabled}
              className="cursor-pointer"
              title={linkedReview ? "Apply all listed linked sections" : "Accept suggestions for this section"}
            >
              <Check className="size-3.5" />
              <span>{linkedReview ? `Accept linked sections (${linkedReview.acceptLabels.length})` : "Accept section"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="quiet-destructive"
              onClick={onReject}
              disabled={disabled}
              className="cursor-pointer"
              title={linkedReview ? "Reject the linked schedule changes" : "Reject suggestions for this section"}
            >
              <X className="size-3.5" />
              <span>{linkedReview ? `Reject linked sections (${linkedReview.rejectLabels.length})` : "Reject section"}</span>
            </Button>
          </div>
        }
      />

      {rowRemoved ? <Alert role="note">
        <AlertTitle>Row removed</AlertTitle>
        <AlertDescription>Accepting deletes this row from the section. Rejecting keeps it unchanged.</AlertDescription>
      </Alert> : null}

      {selectionSummaryPanel}
      {referenceReview?.length ? <details className="text-sm" open={activeViewMode === "stepper"}>
        <summary className="cursor-pointer font-medium">Reference evidence: needs review</summary>
        <p className="mt-1 text-muted-foreground">Review each source and its evidence basis in the topic coverage matrix. A title or catalog description does not verify book text.</p>
        {referenceReview.filter(item => activeViewMode === "grid" || item.rowIndex === safeIndex).map(item => (
          <div key={item.rowIndex} className="mt-2 border-l-2 border-warning pl-3">
            <p className="font-medium">Row {item.rowIndex + 1}: {item.evidenceStatus === "candidate" ? item.bookTitle || "Evidence candidate" : "No evidence available"}</p>
            {item.message && <p className="mt-1">{item.message}</p>}
            {item.rowStatus && <p className="mt-1">Coverage: {item.rowStatus === "complete" ? "the week topic is covered" : item.rowStatus === "partial" ? "the week topic is still uncovered" : item.rowStatus === "unsupported" ? "no supported evidence was found" : "assessment could not complete"}.</p>}
            {item.advisoryVerdict && <p className="mt-1">AI assessment (experimental): {item.advisoryVerdict}. Human review required.</p>}
            {item.chunkExcerpt && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{item.chunkExcerpt}</p>}
            {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && <a className="text-primary underline" href={item.sourceUrl} target="_blank" rel="noreferrer">Open source</a>}
          </div>
        ))}
      </details> : null}

      {referenceMapping?.length ? <details className="text-sm">
        <summary className="cursor-pointer font-medium">Topic coverage matrix</summary>
        <p className="mt-1 text-muted-foreground">Which source supports the topic scope of each week, and what is still uncovered. Title/metadata support is not book-text evidence.</p>
        {referenceMapping.filter(item => activeViewMode === "grid" || item.rowIndex === safeIndex).map(item => (
          <div key={item.rowId} className="mt-2 border-l-2 border-muted-foreground/40 pl-3">
            <p className="font-medium">Row {item.rowIndex + 1}: {item.status === "complete" ? "fully covered" : item.status === "partial" ? "partially covered" : item.status}</p>
            {item.topics.map(topic => (
              <div key={topic.id} className="mt-1">
                <p className="font-medium">{topic.text}{topic.relationship ? " (relationship requirement)" : ""}</p>
                <ul className="ml-4 list-disc">
                  {topic.components.map(component => {
                    const assignments = item.assignments.filter(edge => edge.componentId === component.id);
                    const gap = item.gaps.find(entry => entry.componentId === component.id);
                    return (
                      <li key={component.id}>
                        {assignments.length ? <>
                          <span>{component.phrase}</span>
                          {assignments.map(assignment => {
                            const source = item.sources.find(entry => entry.sourceId === assignment.sourceId);
                            const basisLabel = assignment.basis === "catalog_title" ? "title-based support"
                              : assignment.basis === "identified_page" ? "identified page excerpt (content type unverified)"
                              : assignment.basis === "catalog_contents" ? "catalog contents entry"
                              : assignment.basis === "catalog_description" ? "catalog description" : assignment.basis;
                            return <span key={`${assignment.sourceId}:${assignment.evidenceId}`} className="block pl-3">
                              {source?.title ?? "Source unavailable"}
                              {source?.campus ? <span className="text-muted-foreground"> (campus library)</span> : null}
                              <span className="text-muted-foreground"> · {basisLabel}{assignment.method === "direct_phrase" ? "" : ", model-judged"}</span>
                              {assignment.quote ? <span className="block whitespace-pre-wrap text-muted-foreground">&ldquo;{assignment.quote}&rdquo;</span> : null}
                            </span>;
                          })}
                        </> : <>
                          <span>{component.phrase}</span>: <span className="text-muted-foreground">uncovered{gap ? ` (${gap.reason.replaceAll("_", " ")})` : ""}</span>
                        </>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {item.sources.some(source => source.role === "general_reading") ? <div className="mt-3">
              <p className="font-medium">General readings</p>
              <p className="text-muted-foreground">Selected for course background. These sources do not count toward topic-component coverage.</p>
              <ul className="ml-4 list-disc">
                {item.sources.filter(source => source.role === "general_reading").map(source => <li key={source.sourceId}>
                  <span>{source.title}{source.campus ? " (campus library)" : ""}</span>
                  <span className="block text-muted-foreground">{source.kind !== "web" ? source.generalReadingAssessment?.reason : null}</span>
                </li>)}
              </ul>
            </div> : null}
            {item.suitableReadings?.length ? <div className="mt-3">
              <p className="font-medium">Suggested readings</p>
              <p className="text-muted-foreground">Reviewed as suitable background for this week but not credited with covering its topic.</p>
              <ul className="ml-4 list-disc">
                {item.suitableReadings.map(reading => <li key={`${reading.sourceId}:${reading.componentId}`}>
                  <span>{reading.title}</span>
                  <span className="block text-muted-foreground">{reading.reason}</span>
                </li>)}
              </ul>
            </div> : null}
          </div>
        ))}
      </details> : null}

      {rowAnchorText && activeViewMode === "stepper" ? (
        <AnchorContextBlock label="Current values" text={rowAnchorText} />
      ) : null}

      {activeViewMode === "grid" ? (
        <SectionAiDiffGrid
          reviewFormatting={reviewFormatting}
          renderOperationReview={reviewCell}
          pendingRows={pendingRows}
          existingRows={existingRows}
          loopPreviewColumns={loopPreviewColumns}
          anchorColumns={anchorColumns}
          rowCount={rowCount}
          safeIndex={safeIndex}
          onRowSelect={setRowIndex}
          onReviewField={reviewField}
          disabled={disabled}
          fieldReviewDisabledHint={reviewFieldHint}
          reviewedFields={reviewedFields}
        />
      ) : (
        <div className="@container w-full">
          <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5">
            {(loopPreviewColumns ?? []).map((column) => {
            const existingValue = String(existingRow?.[column.name] ?? "").trim();
            const suggestedValue = rowRemoved ? "" : suggestedRow && !Object.hasOwn(suggestedRow, column.name)
              ? existingValue : String(suggestedRow?.[column.name] ?? "").trim();
            if (!suggestedValue && !existingValue) return null;
            const hasTable = suggestedValue.includes("<table") || existingValue.includes("<table");

            return (
              <div
                key={`${safeIndex}-${column.name}`}
                style={{ "--field-text-align": column.defaultAlignment } as CSSProperties}
                className={cn(
                  "flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                  hasTable && "col-span-full",
                )}
              >
                {/* Field Header matching normal card */}
                <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                  <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
                    {toSafeHeaderCase(column.label || column.name)}
                  </label>
                </div>

                {/* Diff Content */}
                <div className="flex flex-col gap-2 pt-0.5">
                  <AiFieldDiff
                    reviewFormatting={reviewFormatting}
                    current={existingValue}
                    suggested={suggestedValue}
                    disabled={disabled}
                    disabledHint={reviewFieldHint}
                    reviewed={reviewedFields?.[JSON.stringify([safeIndex, column.name])]}
                    onAccept={reviewField ? () => reviewField(safeIndex, column.name, "accept") : undefined}
                    onReject={reviewField ? () => reviewField(safeIndex, column.name, "reject") : undefined}
                    code={
                      /indicator|evidence/i.test(column.name)
                        ? deriveIndicatorCode(rowAnchorText)
                        : undefined
                    }
                  />
                  {reviewCell(safeIndex, column.name, column === loopPreviewColumns?.[0])}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}

function isSingleColumn(rows: SyllabusLoopRow[], loopPreviewColumns?: LoopPreviewColumn[]) {
  return loopPreviewColumns?.length === 1 && rows.every((row) => nonEmptyValues(row).length <= 1);
}
