"use client";

import { useState, useMemo } from "react";
import {
  Braces,
  Code,
  Plus,
  Trash2,
  Lock,
  Sparkles,
  MoreHorizontal,
  Settings2,
  Table,
  FileText,
  PenTool,
  Search,
  Info,
  RotateCcw,
} from "lucide-react";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type {
  LockedFieldsState,
  LockedLoopItem,
} from "@/modules/templates/types/template-classification";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { getLockedLoopItems } from "@/modules/templates/utils/structure-config-helpers";
import { buildPageIndices } from "@/shared/utils/section-pagination";
import { LoopPagination } from "@/shared/components/pagination/loop-pagination";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

type StructureConfigWorkspaceProps = {
  activeTab: string;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleLoopFieldLock: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onToggleLoopAiEnabled?: (loopName: string, enabled: boolean) => void;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onReclassifyVariableToLoop?: (variable: TemplateStructure["variables"][number]) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onReclassifyVariableToRemove?: (variableName: string) => void;
  onSpotClassifyVariable?: (variable: TemplateStructure["variables"][number]) => void;
  onReclassifyLoopToField?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToStatic?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToRemove?: (loop: TemplateStructure["loops"][number]) => void;
  onEditLoop?: (loop: TemplateStructure["loops"][number]) => void;
  onSpotClassifyLoop?: (loop: TemplateStructure["loops"][number]) => void;
  spotClassifyingBlockId?: string | null;
};

// ─── Workspace Global Variables List Tab ───────────────────────────────────
/**
 * Orders variables to match the backend's document-order `sectionOrder` so
 * groups render in template order. Anything not in the sequence (e.g. a field
 * the user added) is pinned to the end, preserving insertion order among them.
 */
function orderBySectionOrder<T extends { name: string }>(
  items: T[],
  sectionOrder?: string[],
): T[] {
  if (!sectionOrder || sectionOrder.length === 0) return items;
  const rank = new Map(sectionOrder.map((id, i) => [id, i]));
  return [...items].sort((a, b) => {
    const ra = rank.get(a.name) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.name) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

function GlobalVariablesTab({
  variables,
  sectionOrder,
  lockedFields,
  previousLockedFields,
  onValueChange,
  onToggleLock,
  onToggleAiEnabled,
  onAiPromptHintChange,
  onReclassifyVariableToLoop,
  onReclassifyVariableToStatic,
  onReclassifyVariableToRemove,
  onSpotClassifyVariable,
  spotClassifyingBlockId,
}: {
  variables: TemplateStructure["variables"];
  sectionOrder?: string[];
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onValueChange: (variableName: string, value: string) => void;
  onToggleLock: (variableName: string, locked: boolean) => void;
  onToggleAiEnabled?: (variableName: string, enabled: boolean) => void;
  onAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onReclassifyVariableToLoop?: (variable: TemplateStructure["variables"][number]) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onReclassifyVariableToRemove?: (variableName: string) => void;
  onSpotClassifyVariable?: (variable: TemplateStructure["variables"][number]) => void;
  spotClassifyingBlockId?: string | null;
}) {
  const uniqueVariables = Array.from(
    new Map((variables ?? []).map((v) => [v.name, v])).values(),
  );
  // The backend's sectionOrder is authoritative; without it the map below would
  // group by the LLM's emission order, which does not match the template.
  const orderedVariables = orderBySectionOrder(uniqueVariables, sectionOrder);

  const sectionMap = new Map<string, typeof uniqueVariables>();
  for (const variable of orderedVariables) {
    const sectionTitle =
      (variable.source as { sectionTitle?: string })?.sectionTitle ||
      "General Fields";
    if (!sectionMap.has(sectionTitle)) {
      sectionMap.set(sectionTitle, []);
    }
    sectionMap.get(sectionTitle)!.push(variable);
  }

  const sections = Array.from(sectionMap.entries()).map(([title, vars]) => ({
    title,
    vars,
  }));

  return (
    <div className="flex h-full flex-col min-h-0">
      <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
        <h2 className="text-xl font-bold tracking-tight text-foreground">Global Fields</h2>
        <p className="text-sm text-muted-foreground">
          Configure default values and lock statuses for global document fields.
        </p>
      </div>

      <ScrollArea className="flex-1 min-h-0 w-full">
        <div className="p-6 flex flex-col gap-8 max-w-full overflow-hidden">
          {sections.length === 0 ? (
            <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center">
              <Braces className="size-8 text-muted-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">No global fields detected</p>
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.title} className="flex flex-col gap-4">
                <div className="flex items-center gap-2 border-b pb-2">
                  <span className="text-sm font-semibold text-foreground">{section.title}</span>
                  <span className="text-xs text-muted-foreground">({section.vars.length} fields)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-start w-full">
                  {section.vars.map((variable) => {
                    const isLocked = variable.locked;
                    const rawValue = lockedFields[variable.name];
                    const systemValue = typeof rawValue === "string" ? rawValue : "";
                    const hasTable = isLocked && systemValue.includes("<table");
                    const blockId = (variable.source as { blockId?: string })?.blockId;

                    return (
                      <div
                        key={variable.name}
                        className={cn(
                          "flex flex-col gap-4 rounded-xl border p-4 shadow-sm transition-colors h-fit",
                          isLocked ? "bg-primary/5 border-primary/20" : "bg-card",
                          hasTable && "sm:col-span-2 md:col-span-3",
                        )}
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={cn(
                                "rounded-lg p-2 transition-colors shrink-0",
                                isLocked ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                              )}
                            >
                              <Braces className="size-4" />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span
                                className="text-sm font-semibold text-foreground truncate"
                                title={variable.label || toSafeHeaderCase(variable.name)}
                              >
                                {variable.label || toSafeHeaderCase(variable.name)}
                              </span>
                              <span className="text-xs text-muted-foreground truncate">
                                {isLocked ? "Locked" : "Editable"}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Switch
                              checked={isLocked}
                              onCheckedChange={(checked) => onToggleLock(variable.name, checked)}
                              className="scale-90"
                            />
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  title="Field options & reclassification"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52 text-xs">
                                <DropdownMenuLabel>Field Options</DropdownMenuLabel>
                                {onSpotClassifyVariable && (
                                  <DropdownMenuItem
                                    onClick={() => onSpotClassifyVariable(variable)}
                                    disabled={spotClassifyingBlockId === blockId}
                                    className="gap-2 text-primary"
                                  >
                                    <Sparkles className="size-3.5" />
                                    <span>Auto-Detect with AI</span>
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
                                {!Number.isInteger((variable.source as { cellIndex?: number })?.cellIndex) && onReclassifyVariableToLoop && (
                                  <DropdownMenuItem onClick={() => onReclassifyVariableToLoop(variable)} className="gap-2">
                                    <Table className="size-3.5" />
                                    <span>Convert to Dynamic Table</span>
                                  </DropdownMenuItem>
                                )}
                                {onReclassifyVariableToStatic && (
                                  <DropdownMenuItem onClick={() => onReclassifyVariableToStatic(variable.name)} className="gap-2">
                                    <Lock className="size-3.5" />
                                    <span>Keep as Static Text</span>
                                  </DropdownMenuItem>
                                )}
                                {onReclassifyVariableToRemove && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => onReclassifyVariableToRemove(variable.name)}
                                      className="gap-2 text-destructive focus:text-destructive"
                                    >
                                      <Trash2 className="size-3.5" />
                                      <span>Remove from Document</span>
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                        {onToggleAiEnabled ? (
                          <div className="flex flex-col gap-2 border-t pt-3">
                            <label className="flex items-center justify-between text-xs">
                              <span className="font-medium">AI Generate</span>
                              <input
                                type="checkbox"
                                checked={variable.aiConfig?.enabled !== false && !isLocked}
                                disabled={isLocked}
                                onChange={(e) => onToggleAiEnabled(variable.name, e.target.checked)}
                                className="h-4 w-4"
                              />
                            </label>
                            {variable.aiConfig?.enabled !== false && !isLocked ? (
                              <input
                                type="text"
                                placeholder="Prompt hint"
                                value={variable.aiConfig?.promptHint ?? ""}
                                onChange={(e) => onAiPromptHintChange?.(variable.name, e.target.value)}
                                className="w-full rounded border bg-background px-2 py-1 text-xs"
                              />
                            ) : null}
                            {isLocked ? (
                              <span className="text-[10px] text-muted-foreground">Locked fields are fixed and not AI-generated.</span>
                            ) : null}
                          </div>
                        ) : null}

                        {isLocked && (
                          <div className="flex flex-col gap-2 border-t pt-3">
                            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                              Default Value
                            </label>
                            {(() => {
                              const prevRaw = previousLockedFields?.[variable.name];
                              const prevVal = typeof prevRaw === "string" ? prevRaw : "";
                              const showPrev = prevVal && prevVal !== systemValue;
                              return (
                                <>
                                  {showPrev ? (
                                    <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-2 py-1.5">
                                      <span className="text-[11px] text-muted-foreground truncate flex-1">Previous: “{prevVal.slice(0, 80)}”</span>
                                      <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] shrink-0" onClick={() => onValueChange(variable.name, prevVal)}>
                                        Restore
                                      </Button>
                                    </div>
                                  ) : null}
                                  <RichTextEditor
                                    value={systemValue}
                                    onChange={(value) => onValueChange(variable.name, value)}
                                    placeholder="Enter standard fixed content for this field..."
                                    variant="default"
                                    showToolbar="external"
                                    fieldLabel={variable.label || toSafeHeaderCase(variable.name)}
                                    className="min-h-[100px]"
                                  />
                                </>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// ─── Workspace Loop Item Child Editor (Recursive, Stacks Vertically) ─────────

/**
 * Renders locked fields split across two columns (even/odd indices). Used by
 * both the primary row editor and the recursive child editor so the
 * field-input markup lives in one place.
 */
function LockedFieldColumns({
  itemKey,
  fields,
  getValue,
  onValueChange,
  placeholder,
}: {
  itemKey: string;
  fields: TemplateStructure["loops"][number]["fields"];
  getValue: (fieldName: string) => string;
  onValueChange: (fieldName: string, value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
      {fields.map((field) => {
        const val = getValue(field.name);
        const hasTable = val.includes("<table");
        return (
          <Field
            key={`${itemKey}-${field.name}`}
            className={cn(hasTable && "col-span-full sm:col-span-2")}
          >
            <FieldLabel className="text-sm font-semibold">
              {toSafeHeaderCase(field.name)}
            </FieldLabel>
            <RichTextEditor
              value={val}
              onChange={(v) => onValueChange(field.name, v)}
              placeholder={placeholder ?? `Enter value for ${field.name}...`}
              variant="default"
              showToolbar="external"
              fieldLabel={toSafeHeaderCase(field.name)}
              className="min-h-[90px]"
            />
          </Field>
        );
      })}
    </div>
  );
}

function LoopItemWorkspaceChild({
  loopName,
  item,
  itemPath,
  lockedFields,
  onValueChange,
  onAddChild,
  onRemove,
}: {
  loopName: string;
  item: LockedLoopItem;
  itemPath: number[];
  lockedFields: TemplateStructure["loops"][number]["fields"];
  onValueChange: (loopName: string, itemPath: number[], fieldName: string, val: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemove: (loopName: string, itemPath: number[]) => void;
}) {
  const children = Array.isArray(item.children) ? item.children : [];
  const label = `Sub-item ${itemPath.slice(1).map((idx) => idx + 1).join(".")}`;

  return (
    <div className="border border-border/80 bg-background/50 rounded-lg p-5 ml-6 mt-4 flex flex-col gap-4">
      <div className="flex items-center justify-between border-b pb-2">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onAddChild(loopName, itemPath)}
            className="h-7 text-xs px-2"
          >
            <Plus className="size-3" /> Add Sub-child
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onRemove(loopName, itemPath)}
            className="h-7 text-xs text-muted-foreground hover:text-destructive px-2"
          >
            <Trash2 className="size-3" /> Remove
          </Button>
        </div>
      </div>

      <LockedFieldColumns
        fields={lockedFields}
        itemKey={`${loopName}-${itemPath.join("-")}`}
        getValue={(fieldName) => {
          const raw = item[fieldName];
          return typeof raw === "string" ? raw : "";
        }}
        onValueChange={(fieldName, v) => onValueChange(loopName, itemPath, fieldName, v)}
      />

      {children.length > 0 && (
        <div className="flex flex-col gap-3">
          {children.map((child, idx) => (
            <LoopItemWorkspaceChild
              key={`${loopName}-${itemPath.join("-")}-child-${idx}`}
              loopName={loopName}
              item={child}
              itemPath={[...itemPath, idx]}
              lockedFields={lockedFields}
              onValueChange={onValueChange}
              onAddChild={onAddChild}
              onRemove={onRemove}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Workspace Loop Tab Editor ──────────────────────────────────────────────
function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

function LoopWorkspaceEditor({
  loop,
  hideHeader = false,
  showSubSectionTitle = false,
  lockedFields,
  loopPages,
  setLoopPage,
  onToggleFieldLock,
  onItemValueChange,
  onAddItem,
  onAddChild,
  onRemoveItem,
  onToggleAiEnabled,
  onAiPromptHintChange,
  onEditLoop,
  onReclassifyLoopToField,
  onReclassifyLoopToStatic,
  onReclassifyLoopToRemove,
  onSpotClassifyLoop,
  spotClassifyingBlockId,
}: {
  loop: TemplateStructure["loops"][number];
  hideHeader?: boolean;
  showSubSectionTitle?: boolean;
  lockedFields: LockedFieldsState;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  onToggleFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onItemValueChange: (loopName: string, itemPath: number[], fieldName: string, value: string) => void;
  onAddItem: (loopName: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onToggleAiEnabled?: (loopName: string, enabled: boolean) => void;
  onAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onEditLoop?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToField?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToStatic?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToRemove?: (loop: TemplateStructure["loops"][number]) => void;
  onSpotClassifyLoop?: (loop: TemplateStructure["loops"][number]) => void;
  spotClassifyingBlockId?: string | null;
}) {
  const visibleFields = loop.fields.filter(
    (field) => !isTemplateControlField(field.name),
  );
  const lockedLoopFields = visibleFields.filter((field) => field.locked);
  const items = getLockedLoopItems(lockedFields, loop.name);
  const pageIndex = loopPages[loop.name] ?? 0;
  const safeIndex = items.length === 0 ? 0 : Math.min(pageIndex, items.length - 1);
  const pageItems = buildPageIndices(safeIndex, items.length);

  const activeItem = items[safeIndex] as LockedLoopItem | undefined;
  const children = activeItem ? (Array.isArray(activeItem.children) ? activeItem.children : []) : [];
  const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;

  return (
    <div className="flex flex-col min-h-0">
      {/* Header */}
      {!hideHeader && (
        <div className="flex items-center justify-between border-b p-6 bg-card/10 shrink-0">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Table className="size-5 text-primary" />
              <span>{loop.label || toHeaderCase(loop.name)}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Configure template structure, field locks, and default values for repeating rows.
            </p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
              >
                <MoreHorizontal className="size-4" />
                <span>Table Options</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 text-xs">
              <DropdownMenuLabel>Table Configuration</DropdownMenuLabel>
              {onSpotClassifyLoop && (
                <DropdownMenuItem
                  onClick={() => onSpotClassifyLoop(loop)}
                  disabled={spotClassifyingBlockId === tableBlockId}
                  className="gap-2 text-primary"
                >
                  <Sparkles className="size-3.5" />
                  <span>Auto-Detect with AI</span>
                </DropdownMenuItem>
              )}
              {onEditLoop && (
                <DropdownMenuItem onClick={() => onEditLoop(loop)} className="gap-2">
                  <Settings2 className="size-3.5" />
                  <span>Configure Columns & Rows</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
              {onReclassifyLoopToField && (
                <DropdownMenuItem onClick={() => onReclassifyLoopToField(loop)} className="gap-2">
                  <FileText className="size-3.5" />
                  <span>Convert to Document Field</span>
                </DropdownMenuItem>
              )}
              {onReclassifyLoopToStatic && (
                <DropdownMenuItem onClick={() => onReclassifyLoopToStatic(loop)} className="gap-2">
                  <Lock className="size-3.5" />
                  <span>Keep as Static Table</span>
                </DropdownMenuItem>
              )}
              {onReclassifyLoopToRemove && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onReclassifyLoopToRemove(loop)}
                    className="gap-2 text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                    <span>Remove from Document</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {onToggleAiEnabled ? (
        <div className="mx-6 mt-4 flex flex-col gap-2 rounded-lg border bg-muted/20 p-4">
          <label className="flex items-center justify-between text-sm">
            <span className="font-medium">AI Generate this section</span>
            <input
              type="checkbox"
              checked={loop.aiConfig?.enabled !== false}
              onChange={(e) => onToggleAiEnabled(loop.name, e.target.checked)}
              className="h-4 w-4"
            />
          </label>
          {loop.aiConfig?.enabled !== false ? (
            <input
              type="text"
              placeholder="Prompt hint for AI"
              value={loop.aiConfig?.promptHint ?? ""}
              onChange={(e) => onAiPromptHintChange?.(loop.name, e.target.value)}
              className="w-full rounded border bg-background px-2 py-1 text-xs"
            />
          ) : (
            <span className="text-xs text-muted-foreground">This section will be excluded from AI generation.</span>
          )}
        </div>
      ) : null}

      <div className="flex flex-col gap-6 p-6">
        {showSubSectionTitle && (
          <div className="flex items-center justify-between border-b pb-2">
            <h3 className="text-base font-semibold text-foreground">
              {loop.label || toHeaderCase(loop.name)}
            </h3>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  title="Table options"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 text-xs">
                <DropdownMenuLabel>Table Configuration</DropdownMenuLabel>
                {onSpotClassifyLoop && (
                  <DropdownMenuItem
                    onClick={() => onSpotClassifyLoop(loop)}
                    disabled={spotClassifyingBlockId === tableBlockId}
                    className="gap-2 text-primary"
                  >
                    <Sparkles className="size-3.5" />
                    <span>Auto-Detect with AI</span>
                  </DropdownMenuItem>
                )}
                {onEditLoop && (
                  <DropdownMenuItem onClick={() => onEditLoop(loop)} className="gap-2">
                    <Settings2 className="size-3.5" />
                    <span>Configure Columns & Rows</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
                {onReclassifyLoopToField && (
                  <DropdownMenuItem onClick={() => onReclassifyLoopToField(loop)} className="gap-2">
                    <FileText className="size-3.5" />
                    <span>Convert to Document Field</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyLoopToStatic && (
                  <DropdownMenuItem onClick={() => onReclassifyLoopToStatic(loop)} className="gap-2">
                    <Lock className="size-3.5" />
                    <span>Keep as Static Table</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyLoopToRemove && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onReclassifyLoopToRemove(loop)}
                      className="gap-2 text-destructive focus:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Remove from Document</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        <div className="flex flex-col gap-4">
          <FieldLabel className="text-xs uppercase tracking-wider text-muted-foreground">
            Template Table Columns
          </FieldLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {visibleFields.map((field) => {
              const isLocked = field.locked;
              return (
                <div
                  key={`${loop.name}-${field.name}`}
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border p-4 shadow-sm transition-colors",
                    isLocked ? "bg-primary/5 border-primary/20" : "bg-card",
                  )}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={cn(
                          "rounded-lg p-2 transition-colors shrink-0",
                          isLocked ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                        )}
                      >
                        <Code className="size-4" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span
                          className="text-sm font-semibold text-foreground truncate"
                          title={field.label || toSafeHeaderCase(field.name)}
                        >
                          {field.label || toSafeHeaderCase(field.name)}
                        </span>
                        <span className="text-xs text-muted-foreground truncate">
                          {isLocked ? "Locked Column" : "Editable Column"}
                        </span>
                      </div>
                    </div>
                    <Switch
                      checked={isLocked}
                      onCheckedChange={(checked) =>
                        onToggleFieldLock(loop.name, field.name, checked)
                      }
                      className="scale-90"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic Items Editor */}
        {lockedLoopFields.length > 0 ? (
          <div className="flex flex-col gap-4 border-t pt-6">
            <div className="flex items-center justify-between">
              <FieldLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                Configured Default Rows ({items.length})
              </FieldLabel>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onAddItem(loop.name)}
                className="gap-2 text-xs"
              >
                <Plus className="size-3.5" />
                Add Row
              </Button>
            </div>

            {activeItem ? (
              <div className="flex flex-col gap-4 rounded-xl border bg-card p-6 shadow-sm">
                <div className="flex items-center justify-between border-b pb-4">
                  <span className="text-sm font-semibold text-foreground">
                    Row {safeIndex + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveItem(loop.name, [safeIndex])}
                      className="gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      Remove Row
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  {lockedLoopFields.map((field) => {
                    const value = activeItem[field.name];
                    const strValue = typeof value === "string" ? value : "";
                    return (
                      <Field key={`${loop.name}-${safeIndex}-${field.name}`}>
                        <FieldLabel className="text-xs font-semibold">
                          {field.label || toSafeHeaderCase(field.name)}
                        </FieldLabel>
                        {field.richText ? (
                          <RichTextEditor
                            value={strValue}
                            onChange={(val) =>
                              onItemValueChange(loop.name, [safeIndex], field.name, val)
                            }
                            placeholder={`Enter fixed value for ${field.label || field.name}...`}
                            variant="default"
                            showToolbar="external"
                            fieldLabel={field.label || toSafeHeaderCase(field.name)}
                            className="min-h-[90px]"
                          />
                        ) : (
                          <input
                            type="text"
                            value={strValue}
                            onChange={(e) =>
                              onItemValueChange(loop.name, [safeIndex], field.name, e.target.value)
                            }
                            placeholder={`Enter default ${field.label || field.name}...`}
                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                          />
                        )}
                      </Field>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {items.length > 1 && (
              <div className="flex items-center justify-between border-t pt-4">
                <LoopPagination
                  sectionId={loop.name}
                  safeIndex={safeIndex}
                  rowCount={items.length}
                  pageItems={pageItems}
                  onPageChange={(page) => {
                    const next = typeof page === "function" ? page(safeIndex) : page;
                    setLoopPage(loop.name, next);
                  }}
                />
                <span className="text-xs text-muted-foreground font-medium">
                  Entry {safeIndex + 1} of {items.length}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center">
            <Lock className="size-8 text-muted-foreground mb-3" />
            <p className="text-sm font-medium text-foreground">No repeating columns are locked</p>
            <p className="text-xs text-muted-foreground max-w-sm mt-1">
              Toggle the switch on table columns above to lock them and set fixed default content.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Workspace Root Container ──────────────────────────────────────────────
export function StructureConfigWorkspace(props: StructureConfigWorkspaceProps) {
  const { activeTab, structure, lockedFields, previousLockedFields } = props;

  if (activeTab === "variables") {
    return (
      <GlobalVariablesTab
        variables={structure.variables ?? []}
        sectionOrder={structure.sectionOrder}
        lockedFields={lockedFields ?? {}}
        previousLockedFields={previousLockedFields}
        onValueChange={props.onVariableValueChange}
        onToggleLock={props.onToggleVariableLock}
        onToggleAiEnabled={props.onToggleVariableAiEnabled}
        onAiPromptHintChange={props.onVariableAiPromptHintChange}
        onReclassifyVariableToLoop={props.onReclassifyVariableToLoop}
        onReclassifyVariableToStatic={props.onReclassifyVariableToStatic}
        onReclassifyVariableToRemove={props.onReclassifyVariableToRemove}
        onSpotClassifyVariable={props.onSpotClassifyVariable}
        spotClassifyingBlockId={props.spotClassifyingBlockId}
      />
    );
  }

  const targetLoop = (structure.loops ?? []).find((l) => l.name === activeTab);
  if (targetLoop) {
    const tableBlockId = (targetLoop.source as { tableBlockId?: string })?.tableBlockId;
    const siblingLoops =
      tableBlockId && tableBlockId.startsWith("tbl_")
        ? (structure.loops ?? []).filter(
            (l) =>
              (l.source as { tableBlockId?: string })?.tableBlockId ===
              tableBlockId,
          )
        : [targetLoop];

    const mainTitle = targetLoop.label || toHeaderCase(targetLoop.name);

    return (
      <div className="flex-1 min-h-0 bg-background/50 flex flex-col overflow-y-auto">
        {/* Single Main Header Banner for the entire tab */}
        <div className="flex items-center justify-between border-b p-6 bg-card/10 shrink-0">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Table className="size-5 text-primary" />
              <span>{mainTitle}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Configure template structure, field locks, and default values for repeating rows.
            </p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
              >
                <MoreHorizontal className="size-4" />
                <span>Table Options</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 text-xs">
              <DropdownMenuLabel>Table Configuration</DropdownMenuLabel>
              {props.onSpotClassifyLoop && (
                <DropdownMenuItem
                  onClick={() => props.onSpotClassifyLoop?.(targetLoop)}
                  disabled={props.spotClassifyingBlockId === tableBlockId}
                  className="gap-2 text-primary"
                >
                  <Sparkles className="size-3.5" />
                  <span>Auto-Detect with AI</span>
                </DropdownMenuItem>
              )}
              {props.onEditLoop && (
                <DropdownMenuItem onClick={() => props.onEditLoop?.(targetLoop)} className="gap-2">
                  <Settings2 className="size-3.5" />
                  <span>Configure Columns & Rows</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
              {props.onReclassifyLoopToField && (
                <DropdownMenuItem onClick={() => props.onReclassifyLoopToField?.(targetLoop)} className="gap-2">
                  <FileText className="size-3.5" />
                  <span>Convert to Document Field</span>
                </DropdownMenuItem>
              )}
              {props.onReclassifyLoopToStatic && (
                <DropdownMenuItem onClick={() => props.onReclassifyLoopToStatic?.(targetLoop)} className="gap-2">
                  <Lock className="size-3.5" />
                  <span>Keep as Static Table</span>
                </DropdownMenuItem>
              )}
              {props.onReclassifyLoopToRemove && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => props.onReclassifyLoopToRemove?.(targetLoop)}
                    className="gap-2 text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                    <span>Remove from Document</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex-1 min-h-0 divide-y">
          {siblingLoops.map((loop) => (
            <LoopWorkspaceEditor
              key={loop.name}
              loop={loop}
              hideHeader={true}
              showSubSectionTitle={siblingLoops.length > 1}
              lockedFields={lockedFields ?? {}}
              loopPages={props.loopPages}
              setLoopPage={props.setLoopPage}
              onToggleFieldLock={props.onToggleLoopFieldLock}
              onItemValueChange={props.onLoopItemValueChange}
              onToggleAiEnabled={props.onToggleLoopAiEnabled}
              onAiPromptHintChange={props.onLoopAiPromptHintChange}
              onAddItem={props.onAddItem}
              onAddChild={props.onAddChild}
              onRemoveItem={props.onRemoveItem}
              onEditLoop={props.onEditLoop}
              onReclassifyLoopToField={props.onReclassifyLoopToField}
              onReclassifyLoopToStatic={props.onReclassifyLoopToStatic}
              onReclassifyLoopToRemove={props.onReclassifyLoopToRemove}
              onSpotClassifyLoop={props.onSpotClassifyLoop}
              spotClassifyingBlockId={props.spotClassifyingBlockId}
            />
          ))}
        </div>
      </div>
    );
  }

  // Safe fallback if activeTab does not match any current loop
  if ((structure.variables ?? []).length > 0) {
    return (
      <GlobalVariablesTab
        variables={structure.variables ?? []}
        lockedFields={lockedFields ?? {}}
        previousLockedFields={previousLockedFields}
        onValueChange={props.onVariableValueChange}
        onToggleLock={props.onToggleVariableLock}
        onReclassifyVariableToLoop={props.onReclassifyVariableToLoop}
        onReclassifyVariableToStatic={props.onReclassifyVariableToStatic}
        onReclassifyVariableToRemove={props.onReclassifyVariableToRemove}
        onSpotClassifyVariable={props.onSpotClassifyVariable}
        spotClassifyingBlockId={props.spotClassifyingBlockId}
      />
    );
  }

  if ((structure.loops ?? []).length > 0) {
    const fallbackLoop = structure.loops[0];
    return (
      <div className="flex-1 min-h-0 bg-background/50 flex flex-col overflow-y-auto">
        <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            {fallbackLoop.label || toHeaderCase(fallbackLoop.name)}
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure template structure, field locks, and default values for repeating rows.
          </p>
        </div>
        <div className="flex-1 min-h-0">
          <LoopWorkspaceEditor
            loop={fallbackLoop}
            hideHeader={true}
            lockedFields={lockedFields ?? {}}
            loopPages={props.loopPages}
            setLoopPage={props.setLoopPage}
            onToggleFieldLock={props.onToggleLoopFieldLock}
            onItemValueChange={props.onLoopItemValueChange}
            onAddItem={props.onAddItem}
            onAddChild={props.onAddChild}
            onRemoveItem={props.onRemoveItem}
            onEditLoop={props.onEditLoop}
            onReclassifyLoopToField={props.onReclassifyLoopToField}
            onReclassifyLoopToStatic={props.onReclassifyLoopToStatic}
            onReclassifyLoopToRemove={props.onReclassifyLoopToRemove}
            onSpotClassifyLoop={props.onSpotClassifyLoop}
            spotClassifyingBlockId={props.spotClassifyingBlockId}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center m-6">
      <Braces className="size-8 text-muted-foreground mb-3" />
      <p className="text-sm font-medium text-foreground">No template structure available</p>
    </div>
  );
}
