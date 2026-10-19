"use client";

import { Braces, Bot, Lock, MoreHorizontal, Table, Trash2 } from "lucide-react";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { getFieldBehaviorLabel } from "./field-behavior-label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

// ─── Workspace Global Variables List Tab ───────────────────────────────────
/**
 * Orders variables to match the backend's document-order `sectionOrder` so
 * groups render in template order. Anything not in the sequence (e.g. a field
 * the user added) is pinned to the end, preserving insertion order among them.
 */
function orderBySectionOrder<T extends { name: string }>(items: T[], sectionOrder?: string[]): T[] {
  if (!sectionOrder || sectionOrder.length === 0) return items;
  const rank = new Map(sectionOrder.map((id, i) => [id, i]));
  return [...items].sort((a, b) => {
    const ra = rank.get(a.name) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.name) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

export function GlobalVariablesTab({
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
  const uniqueVariables = Array.from(new Map((variables ?? []).map((v) => [v.name, v])).values());
  // The backend's sectionOrder is authoritative; without it the map below would
  // group by the LLM's emission order, which does not match the template.
  const orderedVariables = orderBySectionOrder(uniqueVariables, sectionOrder);

  const sectionMap = new Map<string, typeof uniqueVariables>();
  for (const variable of orderedVariables) {
    const sectionTitle =
      (variable.source as { sectionTitle?: string })?.sectionTitle || "General Fields";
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
    <div className="@container flex h-full flex-col min-h-0">
      <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
        <h2 className="text-xl font-bold tracking-tight text-foreground">Global Fields</h2>
        <p className="text-sm text-muted-foreground">
          Fields recognized as program, course, or grading data are filled automatically.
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
                  <span className="text-xs text-muted-foreground">
                    ({section.vars.length} fields)
                  </span>
                </div>

                <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-4 items-start w-full">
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
                                isLocked
                                  ? "bg-primary/20 text-primary"
                                  : "bg-muted text-muted-foreground",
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
                            {variable.valueSource && variable.valueSource !== "user" && variable.valueSource !== "template" ? (
                              <Badge variant="outline" size="pill">
                                {getFieldBehaviorLabel(variable.valueSource)}
                              </Badge>
                            ) : (
                              <Switch
                                checked={isLocked}
                                onCheckedChange={(checked) => onToggleLock(variable.name, checked)}
                                className="scale-90"
                              />
                            )}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="quiet"
                                  size="icon-xs"
                                  className="size-7"
                                  title="Field options & reclassification"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52">
                                <DropdownMenuLabel>Field Options</DropdownMenuLabel>
                                {onSpotClassifyVariable && (
                                  <DropdownMenuItem
                                    onClick={() => onSpotClassifyVariable(variable)}
                                    disabled={spotClassifyingBlockId === blockId}
                                  >
                                    <Bot className="size-3.5" />
                                    <span>Auto-Detect with AI</span>
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
                                {!Number.isInteger(
                                  (variable.source as { cellIndex?: number })?.cellIndex,
                                ) &&
                                  onReclassifyVariableToLoop && (
                                    <DropdownMenuItem
                                      onClick={() => onReclassifyVariableToLoop(variable)}
                                    >
                                      <Table className="size-3.5" />
                                      <span>Convert to Dynamic Table</span>
                                    </DropdownMenuItem>
                                  )}
                                {onReclassifyVariableToStatic && (
                                  <DropdownMenuItem
                                    onClick={() => onReclassifyVariableToStatic(variable.name)}
                                  >
                                    <Lock className="size-3.5" />
                                    <span>Keep as Static Text</span>
                                  </DropdownMenuItem>
                                )}
                                {onReclassifyVariableToRemove && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => onReclassifyVariableToRemove(variable.name)}
                                      variant="destructive"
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
                                onChange={(e) =>
                                  onAiPromptHintChange?.(variable.name, e.target.value)
                                }
                                className="w-full rounded border bg-background px-2 py-1 text-xs"
                              />
                            ) : null}
                            {isLocked ? (
                              <span className="text-xs text-muted-foreground">
                                Locked fields are fixed and not AI-generated.
                              </span>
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
                                    <div className="flex items-center justify-between gap-2 rounded-md border border-warning/20 bg-warning/5 px-2 py-1.5">
                                      <span className="text-xs text-muted-foreground truncate flex-1">
                                        Previous: “{prevVal.slice(0, 80)}”
                                      </span>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 shrink-0"
                                        onClick={() => onValueChange(variable.name, prevVal)}
                                      >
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
                                    className="min-h-25"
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
