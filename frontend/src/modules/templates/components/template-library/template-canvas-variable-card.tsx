"use client";

import {
  Bot,
  FileText,
  Lock,
  MoreHorizontal,
  Table as TableIcon,
  Trash2,
  Unlock,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { CanvasEditableCell } from "./template-canvas-primitives";

type CanvasVariable = TemplateDocumentSection["variables"][number];

interface TemplateCanvasVariableCardProps {
  variable: CanvasVariable;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  activeCellKey: string | null;
  onActivateCell: (key: string) => void;
  onDeactivateCell: () => void;
  fontFamily?: string;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onReclassifyVariableToLoop?: (variableName: string) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onSpotClassifyVariable?: (variableName: string) => void;
  onRemoveVariable?: (variableName: string) => void;
  spotClassifyingBlockId?: string | null;
}

export function TemplateCanvasVariableCard({
  variable,
  lockedFields,
  previousLockedFields,
  activeCellKey,
  onActivateCell,
  onDeactivateCell,
  fontFamily,
  onVariableValueChange,
  onToggleVariableLock,
  onToggleVariableAiEnabled,
  onVariableAiPromptHintChange,
  onReclassifyVariableToLoop,
  onReclassifyVariableToStatic,
  onSpotClassifyVariable,
  onRemoveVariable,
  spotClassifyingBlockId,
}: TemplateCanvasVariableCardProps) {
  const label = variable.label || toHeaderCase(variable.name);
  const isLocked = Boolean(variable.locked);
  const isAiEnabled = variable.aiConfig?.enabled !== false;
  const systemValue = (lockedFields[variable.name] as string) || "";
  const prevRaw = previousLockedFields?.[variable.name];
  const prevVal = typeof prevRaw === "string" ? prevRaw : "";
  const showPrev = isLocked && prevVal && prevVal !== systemValue;
  const hasTable = systemValue.includes("<table");

  return (
    <div
      className={cn(
        "@container/card flex flex-col gap-2 rounded-lg border border-border/80 p-3 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
        hasTable && "col-span-full sm:col-span-2 lg:col-span-3",
        isLocked && "border-primary/25 bg-card",
      )}
    >
      {/* Field Header with Direct Interactive Segmented Switch & Settings Menu — stacks under the controls when the card is narrow */}
      <div className="flex flex-col gap-2 border-b border-border/40 pb-2 @sm/card:flex-row @sm/card:items-center @sm/card:justify-between">
        <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
          {label}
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
                "flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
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
                "flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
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
              title={
                isAiEnabled
                  ? "AI Drafting Enabled (Click to disable)"
                  : "AI Drafting Disabled (Click to enable)"
              }
            >
              <Bot className="size-3.5" />
            </button>
          )}

          {/* More Actions / Reclassify / Delete Menu */}
          {(onReclassifyVariableToLoop ||
            onReclassifyVariableToStatic ||
            onSpotClassifyVariable ||
            onRemoveVariable) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  className="size-7 cursor-pointer"
                  aria-label="Field Options"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 text-xs">
                <DropdownMenuLabel className="text-xs">Field Settings</DropdownMenuLabel>
                {onSpotClassifyVariable && (
                  <DropdownMenuItem
                    onClick={() => onSpotClassifyVariable(variable.name)}
                    disabled={Boolean(spotClassifyingBlockId)}
                    className="cursor-pointer"
                  >
                    <Bot className="size-3.5 text-primary" />
                    <span>Auto-Classify with AI</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyVariableToLoop && (
                  <DropdownMenuItem
                    onClick={() => onReclassifyVariableToLoop(variable.name)}
                    className="cursor-pointer"
                  >
                    <TableIcon className="size-3.5 text-primary" />
                    <span>Convert to Table / List</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyVariableToStatic && (
                  <DropdownMenuItem
                    onClick={() => onReclassifyVariableToStatic(variable.name)}
                    className="cursor-pointer"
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
                      className="text-destructive focus:text-destructive cursor-pointer"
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
          <CanvasEditableCell
            value={systemValue}
            isActive={activeCellKey === `var-${variable.name}`}
            onActivate={() => onActivateCell(`var-${variable.name}`)}
            onDeactivate={onDeactivateCell}
            onChange={(val) => onVariableValueChange(variable.name, val)}
            fontFamily={fontFamily}
            cellClassName="group/cell min-h-12 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40"
            contentClassName="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
            emptyHintClassName="flex items-center gap-1.5 opacity-70 text-xs"
            pencilClassName="size-3.5"
            emptyText={`Click to enter institutional default for ${label}...`}
            editorClassName="min-h-12 bg-background border-0"
            editorPlaceholder={`Enter institutional default for ${label}...`}
            editorFieldLabel={label}
          />
          {showPrev && (
            <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-950 dark:text-amber-200">
              <span className="font-semibold shrink-0">Previous:</span>
              <span className="line-clamp-2 text-xs opacity-90">{prevVal}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 pt-0.5">
          {isAiEnabled ? (
            <div className="flex flex-col gap-1 rounded-md border border-dashed border-primary/30 bg-primary/5 p-2 text-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-primary">
                <span className="flex items-center gap-1">
                  <Bot className="size-3" />
                  SAM Guidance
                </span>
                <span className="text-xs text-muted-foreground font-normal">
                  Faculty authors with AI assistance
                </span>
              </div>
              <input
                type="text"
                value={variable.aiConfig?.promptHint ?? ""}
                onChange={(e) => onVariableAiPromptHintChange?.(variable.name, e.target.value)}
                placeholder="Prompt guidance (e.g. Draft 3-5 measurable outcomes following Bloom's taxonomy)..."
                className="w-full rounded border border-border/80 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
              />
            </div>
          ) : (
            <div className="rounded border border-dashed border-border/70 bg-muted/20 px-2.5 py-1.5 text-xs text-muted-foreground flex items-center justify-between">
              <span>Faculty will enter this field when drafting syllabus.</span>
              <span className="text-xs text-muted-foreground">AI disabled</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
