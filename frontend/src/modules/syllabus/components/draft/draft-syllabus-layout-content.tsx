"use client";

import React, { useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Lock, MessageSquareWarningIcon } from "lucide-react";

import { DraftNavigationFooter } from "./draft-navigation-footer";
import { VariableSectionEditor } from "@/modules/syllabus/components/editor/variable-section-editor";
import { LoopSectionEditor } from "@/modules/syllabus/components/editor/loop-section-editor";
import { WordRibbonToolbar } from "@/shared/components/forms/active-editor-context";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/components/ui/empty";
import { isAiCopilotEligibleSection } from "@/modules/syllabus/utils/ai-copilot";
import { existingHasContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";
import {
  toSafeHeaderCase,
  isSingleTableSection,
  isTableLabelRedundant,
} from "@/shared/utils/utils";

import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import type { EditableSyllabusSection, EditableVariableSection, EditableLoopSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { ActivityLog } from "@/shared/types/approval";

export function DraftSyllabusLayoutContent({
  documentSection,
  allSections,
  form,
  pendingAiByKey,
  currentContents,
  poCount,
  onAcceptPendingKey,
  onRejectPendingKey,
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
  overallProgress,
  status,
}: {
  documentSection?: TemplateDocumentSection;
  allSections: EditableSyllabusSection[];
  form: UseFormReturn<SyllabusDraftFormValues>;
  pendingAiByKey?: Record<string, unknown>;
  currentContents?: SyllabusContents;
  poCount?: number;
  onAcceptPendingKey?: (key: string) => void;
  onRejectPendingKey?: (key: string) => void;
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
  overallProgress?: number;
  status?: string;
}) {
  const sectionsMap = useMemo(() => {
    const map = new Map<string, EditableSyllabusSection>();
    for (const sec of allSections) {
      map.set(sec.id, sec);
    }
    return map;
  }, [allSections]);

  const openRevisionLogs = useMemo(() => {
    if (!initialComments) return [];
    return initialComments.filter((log) => {
      const isResolved =
        Boolean(log.resolvedById) ||
        initialComments.some(
          (other) =>
            other.action === "REVISION_RESOLVED" && other.resolvedById === log.id
        );
      return !isResolved && Boolean(log.note || log.sectionPath);
    });
  }, [initialComments]);

  const getRevisionComments = (id?: string, name?: string) => {
    if (!id || openRevisionLogs.length === 0) return [];
    const sId = String(id).toLowerCase().trim();
    const sName = name ? String(name).toLowerCase().trim() : "";
    return openRevisionLogs.filter((log) => {
      if (!log.sectionPath) return false;
      const target = String(log.sectionPath).toLowerCase().trim();
      return target === sId || target === sName || sId.includes(target) || target.includes(sId);
    });
  };

  const getSectionAi = (section: EditableSyllabusSection): SectionAiBindings | undefined => {
    if (!pendingAiByKey || !currentContents || poCount === undefined) return undefined;
    if (!isAiCopilotEligibleSection(section)) return undefined;
    const pending = pendingAiByKey[section.id] as unknown;
    const existing = currentContents[section.id];
    const hasExisting = existingHasContent(existing as never) ? (existing as never) : undefined;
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
            ? "This syllabus needs at least one program outcome before AI can run."
            : undefined,
      onAcceptSectionPending: () => onAcceptPendingKey?.(section.id),
      onRejectSectionPending: () => onRejectPendingKey?.(section.id),
    } as SectionAiBindings;
  };

  if (!documentSection) {
    return (
      <main className="flex min-w-0 flex-1 flex-col items-center justify-center p-8">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No Section Selected</EmptyTitle>
            <EmptyDescription>Select a section from the syllabus outline to begin editing.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const variables = documentSection.variables;
  const loops = documentSection.loops;
  const isSingleTableSection = variables.length === 0 && loops.length === 1;
  const sectionComments = getRevisionComments(documentSection.id, documentSection.title);

  const allSectionKeys = [...variables.map((v) => v.name), ...loops.map((l) => l.name)];
  const isAnyFieldLocked = allSectionKeys.some((k) => isFieldLockedByOther?.(k));
  const lockedByName = allSectionKeys.map((k) => getFieldLockedByName?.(k)).find(Boolean);

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Sticky Word-style formatting ribbon */}
      <div className="sticky top-0 z-10 border-b border-border/80 bg-background/95 backdrop-blur-xs">
        <WordRibbonToolbar />
      </div>

      <ScrollArea className="flex-1 min-h-0 overflow-hidden">
        <form
          onSubmit={form.handleSubmit(onSave)}
          className="flex w-full flex-col gap-5 p-4 sm:p-6 lg:p-8"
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
                      <Badge
                        variant="outline"
                        className="text-xs border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                      >
                        Locked by {lockedByName || "another instructor"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Fill out course details for this section as they will appear in the exported syllabus.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline" className="text-xs font-medium">
                    {variables.length > 0 ? `${variables.length} field${variables.length > 1 ? "s" : ""}` : ""}
                    {variables.length > 0 && loops.length > 0 ? " · " : ""}
                    {loops.length > 0 ? `${loops.length} table${loops.length > 1 ? "s" : ""}` : ""}
                  </Badge>
                </div>
              </div>

              {/* Program Chair Revision Remarks */}
              {sectionComments.length > 0 && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-950 dark:text-rose-200">
                  <div className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                    <MessageSquareWarningIcon className="size-3.5 shrink-0" />
                    <span>Program Chair Revision Remarks ({sectionComments.length})</span>
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1.5">
                    {sectionComments.map((c) => (
                      <div key={c.id} className="rounded border border-rose-500/20 bg-rose-500/5 px-2.5 py-1.5">
                        <p className="text-[13px] text-foreground leading-relaxed">{c.note}</p>
                        {c.actor?.name && (
                          <span className="mt-1 block text-[10px] text-muted-foreground">
                            — {c.actor.name}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Collaborative SSE Lock Alert */}
              {isAnyFieldLocked && (
                <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <Lock className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    One or more fields in <strong>{documentSection.title}</strong> are currently being edited by <strong>{lockedByName}</strong>. Edits to those fields are locked; changes will auto-sync when saved.
                  </span>
                </div>
              )}

              {/* 1. Form Variables in this Section - Auto-Adjusting 3-Column Grid */}
              {variables.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 xl:gap-4 items-start">
                  {variables.map((v) => {
                    const varSec = (sectionsMap.get(v.name) as EditableVariableSection) ?? {
                      id: v.name,
                      label: v.label || toSafeHeaderCase(v.name),
                      kind: "variable",
                      field: v,
                      readOnly: Boolean(v.locked),
                      aiConfig: v.aiConfig,
                    };
                    const bindings = getSectionAi(varSec);
                    const isLocked = isFieldLockedByOther?.(v.name) ?? false;
                    const lockedBy = getFieldLockedByName?.(v.name) ?? "another instructor";

                    return (
                      <div
                        key={v.name}
                        id={`field-box-${v.name}`}
                        onFocus={() => onSectionFocus?.(v.name)}
                        onClick={() => onSectionFocus?.(v.name)}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            onSectionBlur?.(v.name);
                          }
                        }}
                      >
                        <VariableSectionEditor
                          section={varSec}
                          control={form.control}
                          sectionAi={bindings}
                          isLockedByOther={isLocked}
                          lockedByName={lockedBy}
                        />
                      </div>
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
                    const bindings = getSectionAi(loopSec);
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
                          control={form.control}
                          setValue={form.setValue}
                          sectionAi={bindings}
                          isLockedByOther={isLocked}
                          lockedByName={lockedBy}
                          isSingleTableSection={isSingleTableSection}
                          hideTitle={isRedundant}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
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
        overallProgress={overallProgress}
        status={status}
      />
    </main>
  );
}
