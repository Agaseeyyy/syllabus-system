"use client";

import React, { useMemo, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Lock, Table as TableIcon, Unlock } from "lucide-react";
import { isEditableAutofillField } from "@syllabus-system/shared";

import { DraftNavigationFooter } from "./draft-navigation-footer";
import { SectionRevisionRemarks } from "./section-revision-remarks";
import { VariableSectionEditor } from "@/modules/syllabus/components/editor/variable-section-editor";
import { ManagedSignatoryFieldEditor } from "@/modules/syllabus/components/editor/managed-signatory-field-editor";
import { LoopSectionEditor } from "@/modules/syllabus/components/editor/loop-section-editor";
import { PaginatedLoopGrid } from "@/modules/syllabus/components/editor/paginated-loop-grid";
import { WordRibbonToolbar } from "@/shared/components/forms/word-ribbon-toolbar";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/components/ui/empty";
import {
  toSafeHeaderCase,
  isTableLabelRedundant,
} from "@/shared/utils/utils";
import {
  buildSectionAiBindings,
  collectOpenRevisionLogs,
  filterSectionComments,
} from "./draft-section-helpers";

import { groupManagedSignatoryVariables, type TemplateDocumentSection } from "@/modules/templates";
import type {
  EditableSyllabusSection,
  EditableVariableSection,
  EditableLoopSection,
  LoopRowFocusRequest,
} from "@/modules/syllabus/types/editor";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { SyllabusChoiceCatalog } from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { ActivityLog } from "@/shared/types/approval";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

export function DraftSyllabusLayoutContent({
  documentSection,
  allSections,
  form,
  pendingAiByKey,
  currentContents,
  poCount,
  onAcceptPendingKey,
  onRejectPendingKey,
  isApplyingSuggestion,
  isGenerating,
  proposal,
  loopFocusRequest,
  onLoopFocusRequestHandled,
  assistantTrigger,
  canGoPrevious,
  canGoNext,
  onPrevious,
  onNext,
  onSave,
  isSaving,
  hasChanges,
  readOnly = false,
  isFieldLockedByOther,
  getFieldLockedByName,
  onSectionFocus,
  onSectionBlur,
  initialComments,
  onSubmit,
  isSubmitting,
  incompleteSections,
  status,
  choiceCatalogs = [],
}: {
  documentSection?: TemplateDocumentSection;
  allSections: EditableSyllabusSection[];
  form: UseFormReturn<SyllabusDraftFormValues>;
  pendingAiByKey?: Record<string, unknown>;
  currentContents?: SyllabusContents;
  poCount?: number;
  onAcceptPendingKey?: (key: string, fieldDecision?: { rowIndex: number; field: string; decision: "accept" | "reject" }) => void;
  onRejectPendingKey?: (key: string) => void;
  isApplyingSuggestion?: boolean;
  isGenerating?: boolean;
  proposal?: AiUpdateProposal | null;
  loopFocusRequest?: LoopRowFocusRequest | null;
  onLoopFocusRequestHandled?: (nonce: number) => void;
  assistantTrigger?: React.ReactNode;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onSave: () => void;
  isSaving: boolean;
  hasChanges: boolean;
  readOnly?: boolean;
  isFieldLockedByOther?: (fieldKey: string) => boolean;
  getFieldLockedByName?: (fieldKey: string) => string;
  onSectionFocus?: (fieldKey: string) => void;
  onSectionBlur?: (fieldKey: string) => void;
  initialComments?: ActivityLog[];
  onSubmit?: () => void;
  isSubmitting?: boolean;
  incompleteSections?: string[];
  status?: string;
  choiceCatalogs?: SyllabusChoiceCatalog[];
}) {
  const sectionsMap = useMemo(() => {
    const map = new Map<string, EditableSyllabusSection>();
    for (const sec of allSections) {
      map.set(sec.id, sec);
    }
    return map;
  }, [allSections]);

  // WHY: getEditableSections skips loops whose fields are all locked, so those
  // fixed institutional tables are surfaced here behind an opt-in toggle.
  const fixedLoops = useMemo(
    () =>
      (documentSection?.loops ?? []).filter((loop) => {
        if (sectionsMap.has(loop.name)) return false;
        const dataFields = (loop.fields ?? []).filter(
          (field) => !String(field.name ?? "").startsWith("show_"),
        );
        return dataFields.length > 0 && dataFields.every((field) => field.locked);
      }),
    [documentSection, sectionsMap],
  );
  // WHY: locked variables render read-only via the sectionsMap fallback below;
  // they are hidden by default and revealed by the same opt-in toggle.
  const fixedVariables = useMemo(
    () => (documentSection?.variables ?? []).filter((v) => v.locked),
    [documentSection],
  );
  const [showFixed, setShowFixed] = useState(false);

  const openRevisionLogs = useMemo(
    () => collectOpenRevisionLogs(initialComments),
    [initialComments],
  );

  const aiSource = {
    sections: allSections,
    pendingAiByKey,
    currentContents,
    poCount,
    onAcceptPendingKey,
    onRejectPendingKey,
    isApplyingSuggestion,
    isGenerating,
    proposal,
  };

  if (!documentSection) {
    return (
      <main className="flex min-w-0 flex-1 flex-col items-center justify-center p-8">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No section selected</EmptyTitle>
            <EmptyDescription>Select a section from the syllabus outline to start editing.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const variables = documentSection.variables;
  const variableGroups = groupManagedSignatoryVariables(
    showFixed ? variables : variables.filter((variable) => !variable.locked || !!variable.valueSource),
  );
  const loops = documentSection.loops;
  const isSingleTableSection = variables.length === 0 && loops.length === 1;
  const sectionComments = filterSectionComments(
    openRevisionLogs,
    documentSection.id,
    documentSection.title,
  );

  const allSectionKeys = [...variables.map((v) => v.name), ...loops.map((l) => l.name)];
  const isAnyFieldLocked = allSectionKeys.some((k) => isFieldLockedByOther?.(k));
  const lockedByName = allSectionKeys.map((k) => getFieldLockedByName?.(k)).find(Boolean);

  return (
    <main className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Sticky Word-style formatting ribbon */}
      <div className="sticky top-0 z-10 border-b border-border/80 bg-background/95 backdrop-blur-xs">
        <WordRibbonToolbar />
      </div>

      <ScrollArea className="flex-1 min-h-0 overflow-hidden">
        <form
          onSubmit={form.handleSubmit(onSave)}
          className="flex w-full flex-col gap-5 p-4 @lg:p-6 @3xl:p-8"
        >
          <fieldset disabled={readOnly} className="contents">
            <div className="flex flex-col gap-6">
              {/* Section Header Banner matching Template Studio */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-foreground truncate">
                      {documentSection.title}
                    </h2>
                    {isAnyFieldLocked && (
                      <Badge variant="outline" tint="chart-3">
                        Locked by {lockedByName || "another instructor"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Enter course details for this section. The exported syllabus will use these details.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(fixedLoops.length > 0 || fixedVariables.length > 0) && (
                    <Button
                      type="button"
                      size="sm"
                      variant={showFixed ? "outline" : "ghost"}
                      onClick={() => setShowFixed((v) => !v)}
                      aria-pressed={showFixed}
                      className="cursor-pointer"
                      title={showFixed ? "Hide locked fields" : "Show locked fields"}
                    >
                      {showFixed ? (
                        <Unlock className="size-3.5" />
                      ) : (
                        <Lock className="size-3.5" />
                      )}
                      <span>{showFixed ? "Hide locked" : "Show locked"}</span>
                    </Button>
                  )}
                  <Badge variant="outline">
                    {variableGroups.length > 0 ? `${variableGroups.length} field${variableGroups.length > 1 ? "s" : ""}` : ""}
                    {variableGroups.length > 0 && loops.length > 0 ? " · " : ""}
                    {loops.length > 0 ? `${loops.length} table${loops.length > 1 ? "s" : ""}` : ""}
                  </Badge>
                </div>
              </div>

              {/* Program Chair Revision Remarks */}
              <SectionRevisionRemarks comments={sectionComments} />

              {/* Collaborative SSE Lock Alert */}
              {isAnyFieldLocked && (
                <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  <Lock className="size-3.5 shrink-0 text-warning" />
                  <span>
                    One or more fields in <strong>{documentSection.title}</strong> are currently being edited by <strong>{lockedByName}</strong>. Edits to those fields are locked; changes will auto-sync when saved.
                  </span>
                </div>
              )}

              {/* 1. Form Variables in this Section - Auto-Adjusting Grid.
                  Folds 3→2→1 late (896px/672px) so cards stay roomy when the
                  side panel squeezes the editor. */}
              {variables.length > 0 && (
                <div className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-3.5 @xl:gap-4 items-start">
                  {variableGroups.map(({ variable: v, designation }) => {
                    const varSec = (sectionsMap.get(v.name) as EditableVariableSection) ?? {
                      id: v.name,
                      label: v.label || toSafeHeaderCase(v.name),
                      kind: "variable",
                      field: v,
                      readOnly: !isEditableAutofillField(v) && (v.valueSource ? v.valueSource !== "user" : Boolean(v.locked)),
                      aiConfig: v.aiConfig,
                    };
                    const bindings = buildSectionAiBindings(varSec, aiSource);
                    const isLocked = isFieldLockedByOther?.(v.name) ?? false;
                    const lockedBy = getFieldLockedByName?.(v.name) ?? "another instructor";

                    if (designation) {
                      const designationSection = (sectionsMap.get(designation.name) as EditableVariableSection) ?? {
                        id: designation.name,
                        label: designation.label || toSafeHeaderCase(designation.name),
                        kind: "variable" as const,
                        field: designation,
                        readOnly: !isEditableAutofillField(designation) && (designation.valueSource ? designation.valueSource !== "user" : Boolean(designation.locked)),
                        aiConfig: designation.aiConfig,
                      };

                      return (
                        <ManagedSignatoryFieldEditor
                          key={v.name}
                          section={varSec}
                          designationSection={designationSection}
                          control={form.control}
                          isLockedByOther={isLocked || (isFieldLockedByOther?.(designation.name) ?? false)}
                          lockedByName={lockedBy}
                          onFocus={() => onSectionFocus?.(v.name)}
                          onBlur={() => onSectionBlur?.(v.name)}
                        />
                      );
                    }

                    return (
                      <VariableSectionEditor
                        key={v.name}
                        section={varSec}
                        readOnly={readOnly}
                        control={form.control}
                        sectionAi={bindings}
                        isLockedByOther={isLocked}
                        lockedByName={lockedBy}
                        onFocus={() => onSectionFocus?.(v.name)}
                        onBlur={() => onSectionBlur?.(v.name)}
                      />
                    );
                  })}
                </div>
              )}

              {/* 2. Form Loops / Tables in this Section */}
              {loops.length > 0 && (
                <div className="flex flex-col gap-5">
                  {loops.map((l) => {
                    const loopSec = sectionsMap.get(l.name) as EditableLoopSection;
                    if (!loopSec) return null;
                    const bindings = buildSectionAiBindings(loopSec, aiSource);
                    const isLocked = isFieldLockedByOther?.(l.name) ?? false;
                    const lockedBy = getFieldLockedByName?.(l.name) ?? "another instructor";
                    const isRedundant = isTableLabelRedundant(
                      documentSection.title,
                      loopSec.label,
                      loopSec.id,
                      isSingleTableSection
                    );

                    return (
                      <div
                        key={l.name}
                        id={`loop-box-${l.name}`}
                        onFocus={() => onSectionFocus?.(l.name)}
                        onClick={() => onSectionFocus?.(l.name)}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            onSectionBlur?.(l.name);
                          }
                        }}
                      >
                        <LoopSectionEditor
                          section={loopSec}
                          readOnly={readOnly}
                          control={form.control}
                          setValue={form.setValue}
                          choiceCatalogs={choiceCatalogs}
                          sectionAi={bindings}
                          isLockedByOther={isLocked}
                          lockedByName={lockedBy}
                          isSingleTableSection={isSingleTableSection}
                          hideTitle={isRedundant}
                          focusRequest={
                            loopFocusRequest?.sectionId === l.name ? loopFocusRequest : undefined
                          }
                          onFocusRequestHandled={onLoopFocusRequestHandled}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 3. Fixed institutional tables (all fields locked), hidden by default */}
              {showFixed &&
                fixedLoops.map((loop) => {
                  const section: EditableLoopSection = {
                    id: loop.name,
                    label: loop.label || toSafeHeaderCase(loop.name),
                    kind: "loop",
                    fields: (loop.fields ?? []).filter(
                      (field) => !String(field.name ?? "").startsWith("show_"),
                    ),
                    hideAddRow: true,
                    minLength: 0,
                  };
                  const rawRows = currentContents?.[loop.name];
                  const rows = Array.isArray(rawRows) ? rawRows : [];

                  return (
                    <div
                      key={loop.name}
                      className="flex flex-col gap-3.5 rounded-lg border border-border/80 bg-card/60 p-4 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
                        <div className="flex items-center gap-2">
                          <TableIcon className="size-4 shrink-0" />
                          <h3 className="text-sm sm:text-base font-bold text-foreground">
                            {section.label}
                          </h3>
                          <Badge variant="muted" size="xs" normal>
                            <Lock className="size-2" />
                            <span>Fixed</span>
                          </Badge>
                        </div>
                        <Badge variant="outline">{rows.length} rows</Badge>
                      </div>
                      {rows.length > 0 ? (
                        <PaginatedLoopGrid
                          section={section}
                          control={form.control}
                          rows={rows}
                          fixed
                          onAddRow={() => {}}
                          onRemoveRow={() => {}}
                          atRowCap
                        />
                      ) : (
                        <Empty className="min-h-24">
                          <EmptyDescription>No rows in this table.</EmptyDescription>
                        </Empty>
                      )}
                    </div>
                  );
                })}
            </div>
          </fieldset>
        </form>
      </ScrollArea>

      <DraftNavigationFooter
        canGoPrevious={canGoPrevious}
        canGoNext={canGoNext}
        isSaving={isSaving}
        hasChanges={hasChanges}
        onPrevious={onPrevious}
        onNext={onNext}
        onSave={onSave}
        assistantTrigger={assistantTrigger}
        readOnly={readOnly}
        onSubmit={onSubmit}
        isSubmitting={isSubmitting}
        incompleteSections={incompleteSections}
        status={status}
      />
    </main>
  );
}
