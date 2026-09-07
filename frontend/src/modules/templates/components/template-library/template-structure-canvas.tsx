"use client";

import { useMemo, useState } from "react";
import {
  FileText,
  Table as TableIcon,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Bot,
  MoreHorizontal,
  ArrowLeftRight,
  Pencil,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Layers,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { WordRibbonToolbar } from "@/shared/components/forms/active-editor-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import {
  cn,
  isSingleTableSection as checkIsSingleTableSection,
  isTableLabelRedundant,
} from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type {
  TemplateStructure,
  TemplateVariable,
  TemplateLoop,
} from "@/modules/templates/types/template-structure";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";

interface TemplateStructureCanvasProps {
  section: TemplateDocumentSection | null;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onToggleLoopAiEnabled?: (loopName: string, enabled: boolean) => void;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string, parentPath?: number[]) => void;
  onRemoveItem: (loopName: string, path: number[]) => void;
  onRemoveVariable?: (variableName: string) => void;
  onRemoveLoop?: (loopName: string) => void;
  onReclassifyVariableToLoop?: (variableName: string) => void;
  onReclassifyLoopToVariable?: (loopName: string) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onReclassifyLoopToStatic?: (loopName: string) => void;
  onSpotClassifyVariable?: (variableName: string) => void;
  onSpotClassifyLoop?: (loopName: string) => void;
  spotClassifyingBlockId?: string | null;
  className?: string;
}

export function TemplateStructureCanvas({
  section,
  lockedFields,
  previousLockedFields,
  onVariableValueChange,
  onToggleVariableLock,
  onToggleVariableAiEnabled,
  onVariableAiPromptHintChange,
  onToggleLoopFieldLock,
  onToggleLoopAiEnabled,
  onLoopAiPromptHintChange,
  onLoopItemValueChange,
  onAddItem,
  onRemoveItem,
  onRemoveVariable,
  onRemoveLoop,
  onReclassifyVariableToLoop,
  onReclassifyLoopToVariable,
  onReclassifyVariableToStatic,
  onReclassifyLoopToStatic,
  onSpotClassifyVariable,
  onSpotClassifyLoop,
  spotClassifyingBlockId,
  className,
}: TemplateStructureCanvasProps) {
  const [activeCellKey, setActiveCellKey] = useState<string | null>(null);
  const fontFamily = useTemplateFont();
  const [loopViewModes, setLoopViewModes] = useState<Record<string, "grid" | "stepper">>({});
  const [loopActiveIndex, setLoopActiveIndex] = useState<Record<string, number>>({});

  const isAllSectionLocked =
    Boolean(section && section.lockedCount === section.totalCount && section.totalCount > 0);

  const isAllSectionAiEnabled = Boolean(
    section &&
      section.variables.every((v) => v.aiConfig?.enabled !== false) &&
      section.loops.every((l) => l.aiConfig?.enabled !== false),
  );

  const hasEditableVars = Boolean(
    section &&
      (section.variables.some((v) => !v.locked) ||
        section.loops.some((l) => (l.fields ?? []).some((f) => !f.locked))),
  );

  const handleSectionLockAll = (lock: boolean) => {
    if (!section) return;
    for (const v of section.variables) {
      onToggleVariableLock(v.name, lock);
    }
    for (const l of section.loops) {
      for (const f of l.fields ?? []) {
        if (!f.name.startsWith("show_")) {
          onToggleLoopFieldLock(l.name, f.name, lock);
        }
      }
    }
  };

  const handleSectionAiAll = (enabled: boolean) => {
    if (!section) return;
    for (const v of section.variables) {
      onToggleVariableAiEnabled?.(v.name, enabled);
    }
    for (const l of section.loops) {
      onToggleLoopAiEnabled?.(l.name, enabled);
    }
  };

  if (!section) {
    return (
      <div className="flex flex-1 items-center justify-center p-12 text-sm text-muted-foreground">
        Select a section from the document outline to view and configure.
      </div>
    );
  }

  const isSingleTableSection = checkIsSingleTableSection(section);
  const singleLoop = isSingleTableSection ? section.loops[0] : null;
  const singleLoopViewMode = singleLoop
    ? (loopViewModes[singleLoop.name] ?? "stepper")
    : "stepper";

  return (
    <div className={cn("@container flex flex-1 flex-col min-h-0 bg-background overflow-hidden", className)}>
      {/* Top MS Word-Style Formatting Ribbon (Dedicated purely to text formatting & editing cursor context) */}
      <WordRibbonToolbar />

      {/* Main Document Canvas */}
      <ScrollArea className="flex-1 min-h-0 overflow-hidden">
        <div className="w-full max-w-7xl 2xl:max-w-[1600px] mx-auto p-4 @lg:p-6 @3xl:p-8 flex flex-col gap-6">
          {/* Section Heading with Integrated Batch Actions & View Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3.5">
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {section.title}
              </h2>
              <p className="text-xs text-muted-foreground">
                Configure standard institutional content for this section.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Single Table View Switcher (Focus Card vs Grid) */}
              {isSingleTableSection && singleLoop && (
                <div className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none mr-1">
                  <button
                    type="button"
                    onClick={() =>
                      setLoopViewModes((prev) => ({
                        ...prev,
                        [singleLoop.name]: "stepper",
                      }))
                    }
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-all cursor-pointer",
                      singleLoopViewMode === "stepper"
                        ? "bg-background text-foreground shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Focus Stepper Card View"
                  >
                    <Layers className="size-3" />
                    <span>Focus Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLoopViewModes((prev) => ({
                        ...prev,
                        [singleLoop.name]: "grid",
                      }))
                    }
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-all cursor-pointer",
                      singleLoopViewMode === "grid"
                        ? "bg-background text-foreground shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Table Grid View"
                  >
                    <LayoutGrid className="size-3" />
                    <span>Grid</span>
                  </button>
                </div>
              )}

              <Badge variant="secondary" className="text-xs font-medium px-2.5 py-1 cursor-default">
                {section.lockedCount} fixed · {section.totalCount - section.lockedCount} editable
              </Badge>

              {/* Batch Actions for Multi-Item Sections (or tables with columns) */}
              {section.totalCount > 1 && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSectionLockAll(!isAllSectionLocked)}
                    className={cn(
                      "h-7 px-2.5 text-xs font-medium cursor-pointer gap-1.5 transition-colors",
                      isAllSectionLocked
                        ? "bg-primary/10 border-primary/30 text-primary hover:bg-primary/15"
                        : "hover:bg-muted"
                    )}
                    title={isAllSectionLocked ? "Unlock all fields in this section" : "Lock all fields in this section as institutional defaults"}
                  >
                    {isAllSectionLocked ? (
                      <>
                        <Unlock className="size-3 text-muted-foreground" />
                        <span>Unlock All</span>
                      </>
                    ) : (
                      <>
                        <Lock className="size-3 text-primary" />
                        <span>Lock All</span>
                      </>
                    )}
                  </Button>

                  {onToggleVariableAiEnabled && hasEditableVars && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSectionAiAll(!isAllSectionAiEnabled)}
                      className={cn(
                        "h-7 px-2.5 text-xs font-medium cursor-pointer gap-1.5 transition-colors",
                        isAllSectionAiEnabled
                          ? "bg-primary/10 border-primary/30 text-primary hover:bg-primary/15"
                          : "hover:bg-muted"
                      )}
                      title={isAllSectionAiEnabled ? "Disable AI generation for all fields in this section" : "Enable AI Assistance SAM for all editable fields in this section"}
                    >
                      <Bot className="size-3.5 text-primary" />
                      <span>{isAllSectionAiEnabled ? "Disable AI All" : "Enable AI All"}</span>
                    </Button>
                  )}
                </>
              )}

              {/* Table Options Menu for Single Table Sections */}
              {isSingleTableSection && singleLoop && (onReclassifyLoopToVariable || onReclassifyLoopToStatic || onSpotClassifyLoop || onRemoveLoop) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label="Table Options"
                    >
                      <MoreHorizontal className="size-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52 text-xs">
                    <DropdownMenuLabel className="text-[11px]">Table Settings</DropdownMenuLabel>
                    {onSpotClassifyLoop && (
                      <DropdownMenuItem
                        onClick={() => onSpotClassifyLoop(singleLoop.name)}
                        disabled={Boolean(spotClassifyingBlockId)}
                        className="gap-2 cursor-pointer"
                      >
                        <Bot className="size-3.5 text-primary" />
                        <span>Auto-Classify with AI</span>
                      </DropdownMenuItem>
                    )}
                    {onReclassifyLoopToVariable && (
                      <DropdownMenuItem
                        onClick={() => onReclassifyLoopToVariable(singleLoop.name)}
                        className="gap-2 cursor-pointer"
                      >
                        <FileText className="size-3.5 text-primary" />
                        <span>Convert to Document Field</span>
                      </DropdownMenuItem>
                    )}
                    {onReclassifyLoopToStatic && (
                      <DropdownMenuItem
                        onClick={() => onReclassifyLoopToStatic(singleLoop.name)}
                        className="gap-2 cursor-pointer"
                      >
                        <TableIcon className="size-3.5 text-muted-foreground" />
                        <span>Set as Static Boilerplate</span>
                      </DropdownMenuItem>
                    )}
                    {onRemoveLoop && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => onRemoveLoop(singleLoop.name)}
                          className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                          <span>Remove Table</span>
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          {/* 1. Form Variables in this Section - Auto-Adjusting 3-Column Grid */}
          {section.variables.length > 0 && (
            <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5 @xl:gap-4">
              {section.variables.map((variable) => {
                const isLocked = Boolean(variable.locked);
                const isAiEnabled = variable.aiConfig?.enabled !== false;
                const systemValue =
                  (lockedFields[variable.name] as string) || "";
                const prevRaw = previousLockedFields?.[variable.name];
                const prevVal = typeof prevRaw === "string" ? prevRaw : "";
                const showPrev = isLocked && prevVal && prevVal !== systemValue;
                const hasTable = systemValue.includes("<table");

                return (
                  <div
                    key={variable.name}
                    className={cn(
                      "@container/card flex flex-col gap-2 rounded-lg border border-border/80 p-3 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                      hasTable && "col-span-full sm:col-span-2 lg:col-span-3",
                      isLocked && "border-primary/25 bg-card",
                    )}
                  >
                    {/* Field Header with Direct Interactive Segmented Switch & Settings Menu — stacks under the controls when the card is narrow */}
                    <div className="flex flex-col gap-2 border-b border-border/40 pb-2 @sm/card:flex-row @sm/card:items-center @sm/card:justify-between">
                      <label className="text-xs sm:text-sm font-semibold text-foreground truncate min-w-0 flex-1">
                        {variable.label || toHeaderCase(variable.name)}
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Clear 2-State Segmented Control for Field Lock */}
                        <div
                          role="radiogroup"
                          aria-label="Field lock status"
                          className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={isLocked}
                            onClick={() => onToggleVariableLock(variable.name, true)}
                            className={cn(
                              "flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer",
                              isLocked
                                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                                : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                            )}
                            title="Lock as fixed institutional content"
                          >
                            <Lock className="size-2.5" />
                            <span>Fixed</span>
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={!isLocked}
                            onClick={() => onToggleVariableLock(variable.name, false)}
                            className={cn(
                              "flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer",
                              !isLocked
                                ? "bg-background text-foreground shadow-xs font-semibold border border-border/60"
                                : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                            )}
                            title="Make editable by faculty during syllabus authoring"
                          >
                            <Unlock className="size-2.5" />
                            <span>Editable</span>
                          </button>
                        </div>

                        {!isLocked && onToggleVariableAiEnabled && (
                          <button
                            type="button"
                            onClick={() => onToggleVariableAiEnabled(variable.name, !isAiEnabled)}
                            className={cn(
                              "size-7 rounded-md flex items-center justify-center transition-colors border cursor-pointer",
                              isAiEnabled
                                ? "text-primary bg-primary/10 border-primary/30"
                                : "text-muted-foreground hover:bg-muted border-border/70",
                            )}
                            title={isAiEnabled ? "AI Drafting Enabled (Click to disable)" : "AI Drafting Disabled (Click to enable)"}
                          >
                            <Bot className="size-3.5" />
                          </button>
                        )}

                        {/* More Actions / Reclassify / Delete Menu */}
                        {(onReclassifyVariableToLoop || onReclassifyVariableToStatic || onSpotClassifyVariable || onRemoveVariable) && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                                aria-label="Field Options"
                              >
                                <MoreHorizontal className="size-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52 text-xs">
                              <DropdownMenuLabel className="text-[11px]">Field Settings</DropdownMenuLabel>
                              {onSpotClassifyVariable && (
                                <DropdownMenuItem
                                  onClick={() => onSpotClassifyVariable(variable.name)}
                                  disabled={Boolean(spotClassifyingBlockId)}
                                  className="gap-2 cursor-pointer"
                                >
                                  <Bot className="size-3.5 text-primary" />
                                  <span>Auto-Classify with AI</span>
                                </DropdownMenuItem>
                              )}
                              {onReclassifyVariableToLoop && (
                                <DropdownMenuItem
                                  onClick={() => onReclassifyVariableToLoop(variable.name)}
                                  className="gap-2 cursor-pointer"
                                >
                                  <TableIcon className="size-3.5 text-primary" />
                                  <span>Convert to Table / List</span>
                                </DropdownMenuItem>
                              )}
                              {onReclassifyVariableToStatic && (
                                <DropdownMenuItem
                                  onClick={() => onReclassifyVariableToStatic(variable.name)}
                                  className="gap-2 cursor-pointer"
                                >
                                  <FileText className="size-3.5 text-muted-foreground" />
                                  <span>Set as Static Boilerplate</span>
                                </DropdownMenuItem>
                              )}
                              {onRemoveVariable && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    onClick={() => onRemoveVariable(variable.name)}
                                    className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" />
                                    <span>Remove Field</span>
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </div>

                    {/* Field Content Body */}
                    {isLocked ? (
                      <div className="flex flex-col gap-1.5 pt-0.5">
                        {systemValue.includes("<table") || activeCellKey === `var-${variable.name}` ? (
                          <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
                            <RichTextEditor
                              value={systemValue}
                              onChange={(val) => onVariableValueChange(variable.name, val)}
                              onBlur={() => {
                                if (!systemValue.includes("<table")) setActiveCellKey(null);
                              }}
                              placeholder={`Enter institutional default for ${variable.label || toHeaderCase(variable.name)}...`}
                              variant="inline"
                              showToolbar="external"
                              fieldLabel={variable.label || toHeaderCase(variable.name)}
                              autofocus={!systemValue.includes("<table") ? "end" : false}
                              className="min-h-12 bg-background border-0"
                            />
                          </div>
                        ) : (
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setActiveCellKey(`var-${variable.name}`)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setActiveCellKey(`var-${variable.name}`);
                              }
                            }}
                            className={cn(
                              "group/cell min-h-12 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40",
                              !systemValue && "text-muted-foreground/60 italic text-xs"
                            )}
                            title="Click to edit"
                          >
                            {systemValue ? (
                              <div
                                className="rich-text-content text-xs sm:text-sm text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
                                style={fontFamily ? { fontFamily } : undefined}
                                dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(systemValue) }}
                              />
                            ) : (
                              <span className="flex items-center gap-1.5 opacity-70 text-xs">
                                <Pencil className="size-3.5 shrink-0" />
                                <span>Click to enter institutional default for {variable.label || toHeaderCase(variable.name)}...</span>
                              </span>
                            )}
                            <Pencil className="size-3.5 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
                          </div>
                        )}
                        {showPrev && (
                          <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-950 dark:text-amber-200">
                            <span className="font-semibold shrink-0">Previous:</span>
                            <span className="line-clamp-2 text-[11px] opacity-90">{prevVal}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5 pt-0.5">
                        {isAiEnabled ? (
                          <div className="flex flex-col gap-1 rounded-md border border-dashed border-primary/30 bg-primary/5 p-2 text-xs">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-primary">
                              <span className="flex items-center gap-1">
                                <Bot className="size-3" />
                                SAM Guidance
                              </span>
                              <span className="text-[10px] text-muted-foreground font-normal">
                                Faculty authors with AI assistance
                              </span>
                            </div>
                            <input
                              type="text"
                              value={variable.aiConfig?.promptHint ?? ""}
                              onChange={(e) =>
                                onVariableAiPromptHintChange?.(variable.name, e.target.value)
                              }
                              placeholder="Prompt guidance (e.g. Draft 3-5 measurable outcomes following Bloom's taxonomy)..."
                              className="w-full rounded border border-border/80 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                            />
                          </div>
                        ) : (
                          <div className="rounded border border-dashed border-border/70 bg-muted/20 px-2.5 py-1.5 text-[11px] text-muted-foreground flex items-center justify-between">
                            <span>Faculty will enter this field when drafting syllabus.</span>
                            <span className="text-[10px] text-muted-foreground">AI disabled</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. Tables / Loops in this Section - Full Width */}
          {section.loops.length > 0 && (
            <div className="flex flex-col gap-6">
              {section.loops.map((loop) => {
                const isAiEnabled = loop.aiConfig?.enabled !== false;
                const rawItems = lockedFields[loop.name];
                const items: Record<string, unknown>[] = Array.isArray(rawItems)
                  ? rawItems
                  : [];
                const nonSpecialCols = (loop.fields ?? []).filter(
                  (f) => !f.name.startsWith("show_"),
                );
                const lockedColumns = nonSpecialCols.filter((f) => f.locked);
                const editableColumns = nonSpecialCols.filter((f) => !f.locked);
                const viewMode = loopViewModes[loop.name] ?? "stepper";
                const activeRowIndex = Math.min(
                  Math.max(0, loopActiveIndex[loop.name] ?? 0),
                  Math.max(0, items.length - 1)
                );

                const isRedundant = isTableLabelRedundant(
                  section.title,
                  loop.label || toHeaderCase(loop.name),
                  loop.name,
                  isSingleTableSection
                );

                return (
                  <div
                    key={loop.name}
                    className={cn(
                      "flex flex-col gap-3.5",
                      !isRedundant &&
                        "rounded-lg border border-border/80 bg-card/60 p-4 shadow-2xs"
                    )}
                  >
                    {/* Table Title, View Switcher & Options (Only rendered when not redundant) */}
                    {!isRedundant && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                        <div className="flex items-center gap-2.5">
                          <TableIcon className="size-4 text-primary shrink-0" />
                          <h3 className="text-base font-bold text-foreground">
                            {loop.label || toHeaderCase(loop.name)}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* View Switcher: Focus Stepper vs Grid */}
                          <div className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none">
                            <button
                              type="button"
                              onClick={() =>
                                setLoopViewModes((prev) => ({
                                  ...prev,
                                  [loop.name]: "stepper",
                                }))
                              }
                              className={cn(
                                "flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-all cursor-pointer",
                                viewMode === "stepper"
                                  ? "bg-background text-foreground shadow-2xs font-semibold"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                              title="Focus Stepper Card View"
                            >
                              <Layers className="size-3" />
                              <span>Focus Card</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setLoopViewModes((prev) => ({
                                  ...prev,
                                  [loop.name]: "grid",
                                }))
                              }
                              className={cn(
                                "flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-all cursor-pointer",
                                viewMode === "grid"
                                  ? "bg-background text-foreground shadow-2xs font-semibold"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                              title="Table Grid View"
                            >
                              <LayoutGrid className="size-3" />
                              <span>Grid</span>
                            </button>
                          </div>

                          {/* More Actions / Reclassify / Delete Menu for Table */}
                          {(onReclassifyLoopToVariable ||
                            onReclassifyLoopToStatic ||
                            onSpotClassifyLoop ||
                            onRemoveLoop) && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                                  aria-label="Table Options"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="w-52 text-xs"
                              >
                                <DropdownMenuLabel className="text-[11px]">
                                  Table Settings
                                </DropdownMenuLabel>
                                {onSpotClassifyLoop && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      onSpotClassifyLoop(loop.name)
                                    }
                                    disabled={Boolean(spotClassifyingBlockId)}
                                    className="gap-2 cursor-pointer"
                                  >
                                    <Bot className="size-3.5 text-primary" />
                                    <span>Auto-Classify with AI</span>
                                  </DropdownMenuItem>
                                )}
                                {onReclassifyLoopToVariable && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      onReclassifyLoopToVariable(loop.name)
                                    }
                                    className="gap-2 cursor-pointer"
                                  >
                                    <FileText className="size-3.5 text-primary" />
                                    <span>Convert to Document Field</span>
                                  </DropdownMenuItem>
                                )}
                                {onReclassifyLoopToStatic && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      onReclassifyLoopToStatic(loop.name)
                                    }
                                    className="gap-2 cursor-pointer"
                                  >
                                    <TableIcon className="size-3.5 text-muted-foreground" />
                                    <span>Set as Static Boilerplate</span>
                                  </DropdownMenuItem>
                                )}
                                {onRemoveLoop && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => onRemoveLoop(loop.name)}
                                      className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                                    >
                                      <Trash2 className="size-3.5" />
                                      <span>Remove Table</span>
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Table AI Prompt Hint Bar (when enabled) */}
                    {isAiEnabled && onLoopAiPromptHintChange && (
                      <div className="flex items-center gap-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
                        <Bot className="size-3.5 text-primary shrink-0" />
                        <span className="text-[11px] font-medium text-primary shrink-0">Table AI Prompt:</span>
                        <input
                          type="text"
                          value={loop.aiConfig?.promptHint ?? ""}
                          onChange={(e) => onLoopAiPromptHintChange(loop.name, e.target.value)}
                          placeholder="Instructions for AI table generation (e.g. Generate 18-week topic schedule with contact hours)..."
                          className="flex-1 rounded border border-border/80 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    )}

                    {/* VIEW MODE 1: FOCUS STEPPER CARD (Apple HIG / Typeform Style) */}
                    {viewMode === "stepper" ? (
                      <div className="flex flex-col gap-3.5 pt-1">
                        {/* Stepper Content */}
                        {items.length > 0 ? (
                          <>
                            {/* Stepper Navigation Bar */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-4 py-2 text-xs">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-foreground text-xs">
                                  Row {activeRowIndex + 1} of {items.length}
                                </span>
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                  {lockedColumns.length} fixed · {editableColumns.length} editable
                                </Badge>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={activeRowIndex <= 0}
                                  onClick={() =>
                                    setLoopActiveIndex((prev) => ({
                                      ...prev,
                                      [loop.name]: Math.max(0, activeRowIndex - 1),
                                    }))
                                  }
                                  className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
                                >
                                  <ChevronLeft className="size-3.5" />
                                  <span className="hidden sm:inline">Prev</span>
                                </Button>

                                {/* Jump Pills (<= 8 items) or Dropdown (> 8 items) */}
                                {items.length <= 8 ? (
                                  <div className="flex items-center gap-1">
                                    {items.map((_, dotIdx) => (
                                      <button
                                        key={dotIdx}
                                        type="button"
                                        onClick={() =>
                                          setLoopActiveIndex((prev) => ({
                                            ...prev,
                                            [loop.name]: dotIdx,
                                          }))
                                        }
                                        className={cn(
                                          "size-6 rounded text-[11px] font-medium transition-all cursor-pointer",
                                          dotIdx === activeRowIndex
                                            ? "bg-primary text-primary-foreground shadow-2xs font-bold"
                                            : "text-muted-foreground hover:bg-muted"
                                        )}
                                      >
                                        {dotIdx + 1}
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <select
                                    value={activeRowIndex}
                                    onChange={(e) =>
                                      setLoopActiveIndex((prev) => ({
                                        ...prev,
                                        [loop.name]: Number(e.target.value),
                                      }))
                                    }
                                    className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground cursor-pointer font-medium"
                                  >
                                    {items.map((_, optIdx) => (
                                      <option key={optIdx} value={optIdx}>
                                        Row {optIdx + 1} of {items.length}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={activeRowIndex >= items.length - 1}
                                  onClick={() =>
                                    setLoopActiveIndex((prev) => ({
                                      ...prev,
                                      [loop.name]: Math.min(items.length - 1, activeRowIndex + 1),
                                    }))
                                  }
                                  className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
                                >
                                  <span className="hidden sm:inline">Next</span>
                                  <ChevronRight className="size-3.5" />
                                </Button>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => {
                                    onRemoveItem(loop.name, [activeRowIndex]);
                                    if (activeRowIndex >= items.length - 1) {
                                      setLoopActiveIndex((prev) => ({
                                        ...prev,
                                        [loop.name]: Math.max(0, items.length - 2),
                                      }));
                                    }
                                  }}
                                  className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer ml-1"
                                  title="Delete this entry"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </div>

                            {/* Active Row Fields - Responsive 2/3-Column Bento Grid */}
                            <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5">
                              {nonSpecialCols.map((col) => {
                                const isColLocked = Boolean(col.locked);
                                const currentRow = items[activeRowIndex] || {};
                                const val = (currentRow[col.name] as string) || "";
                                const cellKey = `${loop.name}-${activeRowIndex}-${col.name}`;
                                const isEditing = activeCellKey === cellKey;
                                const hasTable = val.includes("<table");

                                return (
                                  <div
                                    key={col.name}
                                    className={cn(
                                      "@container/card flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                                      hasTable && "col-span-full md:col-span-2 lg:col-span-3",
                                      isColLocked && "border-primary/20 bg-card"
                                    )}
                                  >
                                    {/* Field Header inside the Card with direct Lock Toggle — stacks under the controls when the card is narrow */}
                                    <div className="flex flex-col gap-2 border-b border-border/40 pb-2 @sm/card:flex-row @sm/card:items-center @sm/card:justify-between">
                                      <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
                                        {col.label || toHeaderCase(col.name)}
                                      </label>

                                      {/* Segmented Lock Switch */}
                                      <div
                                        role="radiogroup"
                                        aria-label={`${col.label || col.name} lock status`}
                                        className="inline-flex items-center rounded-md border border-input bg-background p-0.5 shadow-2xs text-xs font-normal select-none shrink-0"
                                      >
                                        <button
                                          type="button"
                                          role="radio"
                                          aria-checked={isColLocked}
                                          onClick={() => onToggleLoopFieldLock(loop.name, col.name, true)}
                                          className={cn(
                                            "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-all cursor-pointer",
                                            isColLocked
                                              ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                                              : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                          )}
                                          title="Lock column as fixed institutional content"
                                        >
                                          <Lock className="size-2.5" />
                                          <span>Fixed</span>
                                        </button>
                                        <button
                                          type="button"
                                          role="radio"
                                          aria-checked={!isColLocked}
                                          onClick={() => onToggleLoopFieldLock(loop.name, col.name, false)}
                                          className={cn(
                                            "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-all cursor-pointer",
                                            !isColLocked
                                              ? "bg-muted text-foreground font-semibold border border-border/50"
                                              : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                          )}
                                          title="Make column editable by faculty during syllabus creation"
                                        >
                                          <Unlock className="size-2.5" />
                                          <span>Editable</span>
                                        </button>
                                      </div>
                                    </div>

                                    {/* Field Value with Click-to-Edit */}
                                    {isColLocked ? (
                                      hasTable || isEditing ? (
                                        <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
                                          <RichTextEditor
                                            value={val}
                                            onChange={(v) =>
                                              onLoopItemValueChange(
                                                loop.name,
                                                [activeRowIndex],
                                                col.name,
                                                v,
                                              )
                                            }
                                            onBlur={() => {
                                              if (!hasTable) setActiveCellKey(null);
                                            }}
                                            placeholder={`Enter institutional ${col.label || col.name}...`}
                                            variant="inline"
                                            showToolbar="external"
                                            fieldLabel={`${col.label || toHeaderCase(col.name)} (Row ${activeRowIndex + 1})`}
                                            autofocus={!hasTable ? "end" : false}
                                            className="min-h-14 bg-background border-0"
                                          />
                                        </div>
                                      ) : (
                                        <div
                                          role="button"
                                          tabIndex={0}
                                          onClick={() => setActiveCellKey(cellKey)}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                              e.preventDefault();
                                              setActiveCellKey(cellKey);
                                            }
                                          }}
                                          className={cn(
                                            "group/cell min-h-14 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40",
                                            !val && "text-muted-foreground/60 italic text-[11px]"
                                          )}
                                          title="Click to edit"
                                        >
                                          {val ? (
                                            <div
                                              className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                                              style={fontFamily ? { fontFamily } : undefined}
                                              dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(val) }}
                                            />
                                          ) : (
                                            <span className="flex items-center gap-1.5 opacity-70">
                                              <Pencil className="size-3 shrink-0" />
                                              <span>Click to enter {col.label || col.name}...</span>
                                            </span>
                                          )}
                                          <Pencil className="size-3 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
                                        </div>
                                      )
                                    ) : (
                                      <div className="p-3 rounded-md bg-muted/20 border border-dashed border-border/60 text-xs text-muted-foreground italic flex items-center justify-between">
                                        <span>Faculty will author this field during syllabus creation.</span>
                                        <span className="text-[10px] text-muted-foreground/80 not-italic font-medium">Editable</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Stepper Footer Action */}
                            <div className="flex items-center justify-between pt-1">
                              {lockedColumns.length === 0 ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="inline-block cursor-not-allowed">
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled
                                        className="h-8 px-3 text-xs font-medium gap-1.5 shadow-2xs pointer-events-none opacity-50"
                                      >
                                        <Plus className="size-3.5 text-primary" />
                                        <span>Add Fixed Row</span>
                                      </Button>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="top">
                                    <p>Set at least one column to Fixed before adding institutional entries.</p>
                                  </TooltipContent>
                                </Tooltip>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    onAddItem(loop.name);
                                    setLoopActiveIndex((prev) => ({ ...prev, [loop.name]: items.length }));
                                  }}
                                  className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
                                >
                                  <Plus className="size-3.5 text-primary" />
                                  <span>Add Fixed Row</span>
                                </Button>
                              )}
                            </div>
                          </>
                        ) : lockedColumns.length > 0 ? (
                          /* When columns are locked but 0 entries exist */
                          <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-8 flex flex-col items-center justify-center text-center gap-3">
                            <TableIcon className="size-6 text-muted-foreground/60" />
                            <div className="flex flex-col gap-1">
                              <p className="font-semibold text-foreground text-xs">No fixed rows configured</p>
                              <p className="text-muted-foreground text-[11px] max-w-md">
                                Click &quot;Add Fixed Row&quot; to define institutional template rows for the fixed columns in this table.
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                onAddItem(loop.name);
                                setLoopActiveIndex((prev) => ({ ...prev, [loop.name]: 0 }));
                              }}
                              className="mt-1 h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
                            >
                              <Plus className="size-3.5 text-primary" />
                              <span>Add Fixed Row</span>
                            </Button>
                          </div>
                        ) : (
                          /* Dynamic Table: When ALL columns are editable */
                          <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-6 flex flex-col items-center justify-center text-center gap-3">
                            <TableIcon className="size-5 text-muted-foreground/60" />
                            <div className="flex flex-col gap-1">
                              <p className="font-semibold text-foreground text-xs">
                                Dynamic Table (Populated by Faculty)
                              </p>
                              <p className="text-muted-foreground text-[11px] max-w-md">
                                All columns are editable. Instructors will author table rows during syllabus drafting. To define institutional template rows, set any column to <strong>Fixed</strong> below:
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 max-w-2xl">
                              {nonSpecialCols.map((col) => (
                                <div
                                  key={col.name}
                                  className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs shadow-2xs"
                                >
                                  <span className="font-medium text-foreground text-xs truncate max-w-[150px]" title={col.label || col.name}>
                                    {col.label || toHeaderCase(col.name)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onToggleLoopFieldLock(loop.name, col.name, true);
                                      if (items.length === 0) {
                                        onAddItem(loop.name);
                                      }
                                    }}
                                    className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted hover:bg-primary hover:text-primary-foreground text-muted-foreground transition-all cursor-pointer"
                                    title="Click to lock column as Fixed and add a template entry"
                                  >
                                    <Lock className="size-2.5" />
                                    <span>Make Fixed</span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* VIEW MODE 2: TABLE GRID WITH HORIZONTAL CANVAS */
                      <div className="flex flex-col gap-2.5 pt-1">
                        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                                <th className="w-10 px-2.5 py-2.5 text-center">#</th>
                                {nonSpecialCols.map((col) => {
                                  const isColLocked = Boolean(col.locked);
                                  return (
                                    <th key={col.name} className="px-3 py-2.5 min-w-[240px]">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-foreground font-semibold">
                                          {col.label || toHeaderCase(col.name)}
                                        </span>
                                        <div
                                          role="radiogroup"
                                          aria-label={`${col.label || col.name} lock status`}
                                          className="inline-flex items-center rounded-md border border-input bg-background p-0.5 shadow-2xs text-xs font-normal select-none shrink-0"
                                        >
                                          <button
                                            type="button"
                                            role="radio"
                                            aria-checked={isColLocked}
                                            onClick={() => onToggleLoopFieldLock(loop.name, col.name, true)}
                                            className={cn(
                                              "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-all cursor-pointer",
                                              isColLocked
                                                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                                                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                            )}
                                            title="Lock column as fixed institutional content"
                                          >
                                            <Lock className="size-2.5" />
                                            <span>Fixed</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="radio"
                                            aria-checked={!isColLocked}
                                            onClick={() => onToggleLoopFieldLock(loop.name, col.name, false)}
                                            className={cn(
                                              "flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-all cursor-pointer",
                                              !isColLocked
                                                ? "bg-muted text-foreground font-semibold border border-border/50"
                                                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                            )}
                                            title="Make column editable by faculty during syllabus creation"
                                          >
                                            <Unlock className="size-2.5" />
                                            <span>Editable</span>
                                          </button>
                                        </div>
                                      </div>
                                    </th>
                                  );
                                })}
                                {lockedColumns.length > 0 && (
                                  <th className="w-16 px-2 py-2.5 text-center">Action</th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                              {lockedColumns.length > 0 ? (
                                <>
                                  {items.map((rowItem, rowIndex) => (
                                    <tr key={`row-${rowIndex}`} className="group/row hover:bg-muted/25 transition-colors">
                                      <td className="w-10 px-2.5 py-2 text-center font-mono text-[11px] text-muted-foreground/60 align-top pt-2.5">
                                        {rowIndex + 1}
                                      </td>
                                      {nonSpecialCols.map((col) => {
                                        const isColLocked = Boolean(col.locked);
                                        const val = (rowItem[col.name] as string) || "";
                                        const cellKey = `${loop.name}-${rowIndex}-${col.name}`;
                                        const isEditing = activeCellKey === cellKey;

                                        return (
                                          <td key={`${rowIndex}-${col.name}`} className="px-3 py-1.5 align-top">
                                            {isColLocked ? (
                                              val.includes("<table") || isEditing ? (
                                                <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
                                                  <RichTextEditor
                                                    value={val}
                                                    onChange={(v) =>
                                                      onLoopItemValueChange(
                                                        loop.name,
                                                        [rowIndex],
                                                        col.name,
                                                        v,
                                                      )
                                                    }
                                                    onBlur={() => {
                                                      if (!val.includes("<table")) setActiveCellKey(null);
                                                    }}
                                                    placeholder={`Enter ${col.label || col.name}...`}
                                                    variant="inline"
                                                    showToolbar="external"
                                                    fieldLabel={`${col.label || toHeaderCase(col.name)} (Row ${rowIndex + 1})`}
                                                    autofocus={!val.includes("<table") ? "end" : false}
                                                    className="min-h-8 bg-background border-0"
                                                  />
                                                </div>
                                              ) : (
                                                <div
                                                  role="button"
                                                  tabIndex={0}
                                                  onClick={() => setActiveCellKey(cellKey)}
                                                  onKeyDown={(e) => {
                                                    if (e.key === "Enter" || e.key === " ") {
                                                      e.preventDefault();
                                                      setActiveCellKey(cellKey);
                                                    }
                                                  }}
                                                  className={cn(
                                                    "group/cell min-h-8 px-2.5 py-1.5 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-transparent hover:border-border/60 hover:bg-muted/40",
                                                    !val && "text-muted-foreground/60 italic text-[11px]"
                                                  )}
                                                  title="Click to edit"
                                                >
                                                  {val ? (
                                                    <div
                                                      className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                                                      style={fontFamily ? { fontFamily } : undefined}
                                                      dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(val) }}
                                                    />
                                                  ) : (
                                                    <span className="flex items-center gap-1.5 opacity-70">
                                                      <Pencil className="size-3 shrink-0" />
                                                      <span>Click to enter {col.label || col.name}...</span>
                                                    </span>
                                                  )}
                                                  <Pencil className="size-3 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
                                                </div>
                                              )
                                            ) : (
                                              <div className="px-2.5 py-1.5 rounded bg-muted/30 border border-dashed border-border/60 text-[11px] text-muted-foreground italic">
                                                Faculty editable
                                              </div>
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="px-2 py-1.5 text-center align-top pt-2">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-xs"
                                          onClick={() => onRemoveItem(loop.name, [rowIndex])}
                                          className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer opacity-0 group-hover/row:opacity-100 transition-opacity"
                                          title="Remove Row"
                                          aria-label={`Remove row ${rowIndex + 1}`}
                                        >
                                          <Trash2 className="size-3.5" />
                                        </Button>
                                      </td>
                                    </tr>
                                  ))}
                                  {items.length === 0 && (
                                    <tr>
                                      <td
                                        colSpan={nonSpecialCols.length + 2}
                                        className="p-4 text-center text-xs text-muted-foreground"
                                      >
                                        No fixed rows configured. Click &quot;Add Fixed Row&quot; below to define institutional template rows.
                                      </td>
                                    </tr>
                                  )}
                                </>
                              ) : (
                                <tr>
                                  <td
                                    colSpan={nonSpecialCols.length + 1}
                                    className="p-6 text-center text-xs text-muted-foreground"
                                  >
                                    <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                                      <TableIcon className="size-5 text-muted-foreground/60" />
                                      <p className="font-semibold text-foreground">
                                        Dynamic Table (Populated by Faculty)
                                      </p>
                                      <p className="text-muted-foreground text-[11px] max-w-md">
                                        All columns are editable. Instructors will author table rows during syllabus drafting. Switch any column to <strong>Fixed</strong> above to configure institutional template rows.
                                      </p>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex items-center justify-between">
                          {lockedColumns.length === 0 ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="inline-block cursor-not-allowed">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    className="h-8 px-3 text-xs font-medium gap-1.5 shadow-2xs pointer-events-none opacity-50"
                                  >
                                    <Plus className="size-3.5 text-primary" />
                                    <span>Add Fixed Row</span>
                                  </Button>
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top">
                                <p>Set at least one column to Fixed above to add institutional rows.</p>
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onAddItem(loop.name)}
                              className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
                            >
                              <Plus className="size-3.5 text-primary" />
                              <span>Add Fixed Row</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
