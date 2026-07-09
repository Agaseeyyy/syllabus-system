"use client";

import { Braces, Code, Plus, Trash2, ChevronLeftIcon, ChevronRightIcon, Lock } from "lucide-react";
import { cn, toSafeHeaderCase } from "@/shared/lib/utils";
import { toHeaderCase } from "js-convert-case";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { LockedFieldsState, LockedLoopItem } from "@/modules/templates/types/template-classification";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { getLockedLoopItems } from "@/modules/templates/utils/structure-config-helpers";
import { buildPageIndices } from "@/modules/syllabus/utils/syllabus-section";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from "@/shared/components/ui/pagination";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

type StructureConfigWorkspaceProps = {
  activeTab: string;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onLoopItemValueChange: (loopName: string, itemPath: number[], fieldName: string, value: string) => void;
  onAddItem: (loopName: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
};

// ─── Workspace Global Variables List Tab ───────────────────────────────────
function GlobalVariablesTab({
  variables,
  lockedFields,
  onValueChange,
  onToggleLock,
}: {
  variables: TemplateStructure["variables"];
  lockedFields: LockedFieldsState;
  onValueChange: (variableName: string, value: string) => void;
  onToggleLock: (variableName: string, locked: boolean) => void;
}) {
  const col1 = variables.filter((_, idx) => idx % 3 === 0);
  const col2 = variables.filter((_, idx) => idx % 3 === 1);
  const col3 = variables.filter((_, idx) => idx % 3 === 2);
  const columns = [col1, col2, col3];

  return (
    <div className="flex h-full flex-col min-h-0">
      <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
        <h2 className="text-xl font-bold tracking-tight text-foreground">Global Fields</h2>
        <p className="text-sm text-muted-foreground">
          Configure default values and lock statuses for global document fields.
        </p>
      </div>

      <ScrollArea className="flex-1 min-h-0 w-full">
        <div className="p-6 flex flex-col gap-6 max-w-full">
          {variables.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              {columns.map((columnVariables, colIdx) => (
                <div key={colIdx} className="flex flex-col gap-4">
                  {columnVariables.map((variable) => {
                    const isLocked = variable.locked;
                    const rawValue = lockedFields[variable.name];
                    const systemValue = typeof rawValue === "string" ? rawValue : "";

                    return (
                      <div
                        key={variable.name}
                        className={cn(
                          "flex flex-col gap-4 rounded-xl border p-4 shadow-sm transition-colors h-fit",
                          isLocked ? "bg-primary/5 border-primary/20" : "bg-card"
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
                              <span className="text-sm font-semibold text-foreground truncate" title={toSafeHeaderCase(variable.name)}>
                                {toSafeHeaderCase(variable.name)}
                              </span>
                              <span className="text-[10px] text-muted-foreground truncate">
                                {isLocked ? "Locked" : "Editable"}
                              </span>
                            </div>
                          </div>
                          <Switch
                            checked={isLocked}
                            onCheckedChange={(checked) => onToggleLock(variable.name, checked)}
                            className="scale-90"
                          />
                        </div>

                        {isLocked && (
                          <div className="flex flex-col gap-2 border-t pt-3">
                            <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                              Default Value
                            </label>
                            <RichTextEditor
                              value={systemValue}
                              onChange={(value) => onValueChange(variable.name, value)}
                              placeholder="Enter default value..."
                              variant="inline"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center">
              <Braces className="size-8 text-muted-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">No global fields detected</p>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// ─── Workspace Loop Item Child Editor (Recursive, Stacks Vertically) ─────────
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
        <div className="flex flex-col gap-4">
          {lockedFields.filter((_, idx) => idx % 2 === 0).map((field) => {
            const rawItemVal = item[field.name];
            const val = typeof rawItemVal === "string" ? rawItemVal : "";
            return (
              <Field key={`${loopName}-${itemPath.join("-")}-${field.name}`}>
                <FieldLabel className="text-sm font-semibold">{toSafeHeaderCase(field.name)}</FieldLabel>
                <RichTextEditor
                  value={val}
                  onChange={(v) => onValueChange(loopName, itemPath, field.name, v)}
                  placeholder={`Enter value for ${field.name}...`}
                  variant="inline"
                />
              </Field>
            );
          })}
        </div>
        <div className="flex flex-col gap-4">
          {lockedFields.filter((_, idx) => idx % 2 === 1).map((field) => {
            const rawItemVal = item[field.name];
            const val = typeof rawItemVal === "string" ? rawItemVal : "";
            return (
              <Field key={`${loopName}-${itemPath.join("-")}-${field.name}`}>
                <FieldLabel className="text-sm font-semibold">{toSafeHeaderCase(field.name)}</FieldLabel>
                <RichTextEditor
                  value={val}
                  onChange={(v) => onValueChange(loopName, itemPath, field.name, v)}
                  placeholder={`Enter value for ${field.name}...`}
                  variant="inline"
                />
              </Field>
            );
          })}
        </div>
      </div>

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
function LoopWorkspaceEditor({
  loop,
  lockedFields,
  loopPages,
  setLoopPage,
  onToggleFieldLock,
  onItemValueChange,
  onAddItem,
  onAddChild,
  onRemoveItem,
}: {
  loop: TemplateStructure["loops"][number];
  lockedFields: LockedFieldsState;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  onToggleFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onItemValueChange: (loopName: string, itemPath: number[], fieldName: string, value: string) => void;
  onAddItem: (loopName: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
}) {
  const lockedLoopFields = loop.fields.filter((field) => field.locked);
  const items = getLockedLoopItems(lockedFields, loop.name);
  const pageIndex = loopPages[loop.name] ?? 0;
  const safeIndex = items.length === 0 ? 0 : Math.min(pageIndex, items.length - 1);
  const pageItems = buildPageIndices(safeIndex, items.length);

  const activeItem = items[safeIndex] as LockedLoopItem | undefined;
  const children = activeItem ? (Array.isArray(activeItem.children) ? activeItem.children : []) : [];

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Header */}
      <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
        <h2 className="text-xl font-bold tracking-tight text-foreground">
          {toHeaderCase(loop.name)}
        </h2>
        <p className="text-sm text-muted-foreground">
          Configure template structure, fields locks, and default values for repeating rows.
        </p>
      </div>

      <ScrollArea className="flex-1 min-h-0 w-full">
        <div className="p-6 flex flex-col gap-6 max-w-full">
          {/* Fields Lock Schema Editor */}
          <div className="flex flex-col gap-3">
            <span className="text-sm font-semibold text-foreground">Schema Configuration</span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {loop.fields.map((field) => {
                const isLocked = field.locked;
                return (
                  <div
                    key={field.name}
                    className={cn(
                      "flex items-center justify-between gap-4 rounded-xl border p-4 shadow-sm transition-colors",
                      isLocked ? "bg-primary/5 border-primary/20" : "bg-card"
                    )}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-semibold">{toSafeHeaderCase(field.name)}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {isLocked ? "System Controlled" : "User Editable"}
                      </span>
                    </div>
                    <Switch
                      checked={isLocked}
                      onCheckedChange={(checked) => onToggleFieldLock(loop.name, field.name, checked)}
                      className="scale-90"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Default Loop Items Workspace */}
          {lockedLoopFields.length > 0 ? (
            <div className="flex flex-col gap-4 mt-2">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-sm font-semibold text-foreground">Default Row Entries</span>
                <Button type="button" variant="outline" size="sm" onClick={() => onAddItem(loop.name)}>
                  <Plus className="size-4" /> Add Primary Row
                </Button>
              </div>

              {items.length > 0 && activeItem ? (
                <div className="flex flex-col gap-6 border rounded-xl bg-card p-6">
                  <div className="flex items-center justify-between border-b pb-3">
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold">Row Entry {safeIndex + 1}</span>
                      <span className="text-xs text-muted-foreground">
                        Configure default content for row {safeIndex + 1}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onAddChild(loop.name, [safeIndex])}
                      >
                        <Plus className="size-4" /> Add Child Item
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onRemoveItem(loop.name, [safeIndex]);
                          if (safeIndex > 0) setLoopPage(loop.name, safeIndex - 1);
                        }}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" /> Delete Row
                      </Button>
                    </div>
                  </div>

                  {/* Primary Row Locked Fields Inputs - INDEPENDENT TWO-COLUMN FLEX STACKS */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                    <div className="flex flex-col gap-4">
                      {lockedLoopFields.filter((_, idx) => idx % 2 === 0).map((field) => {
                        const rawActiveVal = activeItem[field.name];
                        const val = typeof rawActiveVal === "string" ? rawActiveVal : "";
                        return (
                          <Field key={`${loop.name}-${safeIndex}-${field.name}`}>
                            <FieldLabel className="text-sm font-semibold">{toSafeHeaderCase(field.name)}</FieldLabel>
                            <RichTextEditor
                              value={val}
                              onChange={(v) => onItemValueChange(loop.name, [safeIndex], field.name, v)}
                              placeholder={`Enter default value...`}
                              variant="inline"
                            />
                          </Field>
                        );
                      })}
                    </div>
                    <div className="flex flex-col gap-4">
                      {lockedLoopFields.filter((_, idx) => idx % 2 === 1).map((field) => {
                        const rawActiveVal = activeItem[field.name];
                        const val = typeof rawActiveVal === "string" ? rawActiveVal : "";
                        return (
                          <Field key={`${loop.name}-${safeIndex}-${field.name}`}>
                            <FieldLabel className="text-sm font-semibold">{toSafeHeaderCase(field.name)}</FieldLabel>
                            <RichTextEditor
                              value={val}
                              onChange={(v) => onItemValueChange(loop.name, [safeIndex], field.name, v)}
                              placeholder={`Enter default value...`}
                              variant="inline"
                            />
                          </Field>
                        );
                      })}
                    </div>
                  </div>

                  {/* Nested Loop Item Children Workspace */}
                  {children.length > 0 && (
                    <div className="flex flex-col gap-1 border-t pt-4">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Nested Sub-hierarchy
                      </span>
                      <div className="flex flex-col gap-2">
                        {children.map((child, idx) => (
                          <LoopItemWorkspaceChild
                            key={`${loop.name}-${safeIndex}-child-${idx}`}
                            loopName={loop.name}
                            item={child}
                            itemPath={[safeIndex, idx]}
                            lockedFields={lockedLoopFields}
                            onValueChange={onItemValueChange}
                            onAddChild={onAddChild}
                            onRemove={onRemoveItem}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center">
                  <Code className="size-8 text-muted-foreground mb-3" />
                  <p className="text-sm font-medium text-foreground">No row entries configured</p>
                  <p className="text-xs text-muted-foreground max-w-sm mt-1">
                    Add row entries to configure default/system content for locked repeating fields.
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={() => onAddItem(loop.name)} className="mt-4">
                    Add First Row
                  </Button>
                </div>
              )}

              {/* Pagination Controls */}
              {items.length > 1 && (
                <div className="border-t pt-4 shrink-0 flex items-center justify-between">
                  <Pagination className="mx-0 w-full justify-start sm:w-auto">
                    <PaginationContent className="flex-wrap gap-1">
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={safeIndex === 0}
                          onClick={() => setLoopPage(loop.name, Math.max(0, safeIndex - 1))}
                          className="gap-1"
                        >
                          <ChevronLeftIcon className="size-4" />
                          <span>Previous</span>
                        </Button>
                      </PaginationItem>
                      {pageItems.map((item, idx) =>
                        item === "ellipsis" ? (
                          <PaginationItem key={`ellipsis-${idx}`}>
                            <PaginationEllipsis />
                          </PaginationItem>
                        ) : (
                          <PaginationItem key={item}>
                            <Button
                              type="button"
                              variant={item === safeIndex ? "outline" : "ghost"}
                              size="icon"
                              onClick={() => setLoopPage(loop.name, item)}
                              className="size-8 text-xs"
                            >
                              {item + 1}
                            </Button>
                          </PaginationItem>
                        ),
                      )}
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={safeIndex >= items.length - 1}
                          onClick={() => setLoopPage(loop.name, Math.min(items.length - 1, safeIndex + 1))}
                          className="gap-1"
                        >
                          <span>Next</span>
                          <ChevronRightIcon className="size-4" />
                        </Button>
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                  <span className="text-xs text-muted-foreground font-medium">
                    Entry {safeIndex + 1} of {items.length}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center">
              <Lock className="size-8 text-muted-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">No repeating fields are locked</p>
              <p className="text-xs text-muted-foreground max-w-sm mt-1">
                Toggle the switch on loop fields above to lock them and set default content.
              </p>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// ─── Workspace Root Container ──────────────────────────────────────────────
export function StructureConfigWorkspace(props: StructureConfigWorkspaceProps) {
  const { activeTab, structure, lockedFields } = props;

  if (activeTab === "variables") {
    return (
      <GlobalVariablesTab
        variables={structure.variables}
        lockedFields={lockedFields}
        onValueChange={props.onVariableValueChange}
        onToggleLock={props.onToggleVariableLock}
      />
    );
  }

  const loop = structure.loops.find((l) => l.name === activeTab);
  if (loop) {
    return (
      <LoopWorkspaceEditor
        loop={loop}
        lockedFields={lockedFields}
        loopPages={props.loopPages}
        setLoopPage={props.setLoopPage}
        onToggleFieldLock={props.onToggleLoopFieldLock}
        onItemValueChange={props.onLoopItemValueChange}
        onAddItem={props.onAddItem}
        onAddChild={props.onAddChild}
        onRemoveItem={props.onRemoveItem}
      />
    );
  }

  return null;
}
