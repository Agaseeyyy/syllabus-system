"use client";

import { Code, Lock, MoreHorizontal, Plus, Table, Trash2 } from "lucide-react";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type {
  LockedFieldsState,
  LockedLoopItem,
} from "@/modules/templates/types/template-classification";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { getLockedLoopItems } from "@/modules/templates/utils/structure-config-helpers";
import { buildPageIndices } from "@/shared/utils/section-pagination";
import { LoopPagination } from "./loop-pagination";
import { StructureConfigTableOptionsMenu } from "./structure-config-table-options-menu";

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

// ─── Workspace Loop Tab Editor ──────────────────────────────────────────────
export function LoopWorkspaceEditor({
  loop,
  hideHeader = false,
  showSubSectionTitle = false,
  lockedFields,
  loopPages,
  setLoopPage,
  onToggleFieldLock,
  onItemValueChange,
  onAddItem,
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

          <StructureConfigTableOptionsMenu
            loop={loop}
            tableBlockId={tableBlockId}
            spotClassifyingBlockId={spotClassifyingBlockId}
            onSpotClassifyLoop={onSpotClassifyLoop}
            onEditLoop={onEditLoop}
            onReclassifyLoopToField={onReclassifyLoopToField}
            onReclassifyLoopToStatic={onReclassifyLoopToStatic}
            onReclassifyLoopToRemove={onReclassifyLoopToRemove}
            trigger={
              <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                <MoreHorizontal className="size-4" />
                <span>Table Options</span>
              </Button>
            }
          />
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
            <StructureConfigTableOptionsMenu
              loop={loop}
              tableBlockId={tableBlockId}
              spotClassifyingBlockId={spotClassifyingBlockId}
              onSpotClassifyLoop={onSpotClassifyLoop}
              onEditLoop={onEditLoop}
              onReclassifyLoopToField={onReclassifyLoopToField}
              onReclassifyLoopToStatic={onReclassifyLoopToStatic}
              onReclassifyLoopToRemove={onReclassifyLoopToRemove}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  title="Table options"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              }
            />
          </div>
        )}

        <div className="flex flex-col gap-4">
          <FieldLabel className="text-xs uppercase tracking-wider text-muted-foreground">
            Template Table Columns
          </FieldLabel>
          <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-4">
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
                  Row {safeIndex + 1} of {items.length}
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
