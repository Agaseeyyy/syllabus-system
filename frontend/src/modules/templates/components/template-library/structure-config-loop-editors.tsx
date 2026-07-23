"use client";

import { Code, Plus, Trash2 } from "lucide-react";
import { toHeaderCase } from "js-convert-case";

import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/shared/components/ui/accordion";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { Textarea } from "@/shared/components/ui/textarea";
import { isHtml } from "@/shared/utils/rich-text";
import { toSafeHeaderCase } from "@/shared/lib/utils";
import type { LockedLoopItem } from "@/modules/templates/types/template-classification";
import { FieldRow } from "./structure-config-locked-fields";
import { getLockedLoopItems } from "@/modules/templates/utils/structure-config-helpers";
import type {
  LoopItemEditorProps,
  LoopSectionProps,
} from "@/modules/templates/types/structure-config-loop";

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

function getLoopItemChildren(item: LockedLoopItem) {
  return Array.isArray(item.children) ? item.children : [];
}

function getLoopItemLabel(itemPath: number[]) {
  return `Item ${itemPath.map((index) => index + 1).join(".")}`;
}

export function LoopItemEditor({
  loopName,
  item,
  itemPath,
  lockedFields,
  onValueChange,
  onAddChild,
  onRemove,
}: LoopItemEditorProps) {
  const children = getLoopItemChildren(item);

  function getFieldValue(fieldName: string) {
    const value = item[fieldName];
    return typeof value === "string" ? value : "";
  }

  return (
    <div className="border-t border-border/50 px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {getLoopItemLabel(itemPath)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onAddChild(loopName, itemPath)}
          >
            <Plus data-icon="inline-start" />
            Add child
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onRemove(loopName, itemPath)}
          >
            <Trash2 data-icon="inline-start" />
            Remove
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {lockedFields.map((field) => (
          <Field key={`${loopName}-${itemPath.join("-")}-${field.name}`}>
            <FieldLabel>{field.name}</FieldLabel>
            {field.richText || isHtml(getFieldValue(field.name)) ? (
              <RichTextEditor
                value={getFieldValue(field.name)}
                onChange={(value) =>
                  onValueChange(loopName, itemPath, field.name, value)
                }
                placeholder={`Enter value for ${field.name}...`}
                className="max-w-prose"
              />
            ) : (
              <Textarea
                value={getFieldValue(field.name)}
                onChange={(event) =>
                  onValueChange(
                    loopName,
                    itemPath,
                    field.name,
                    event.target.value,
                  )
                }
                placeholder={`Enter value for ${field.name}...`}
                className="min-h-0 max-w-prose bg-background text-sm resize-none"
              />
            )}
          </Field>
        ))}
      </div>

      {children.length > 0 ? (
        <div className="ml-6 mt-4 flex flex-col gap-3 border-l pl-4">
          {children.map((child, childIndex) => (
            <LoopItemEditor
              key={`${loopName}-${itemPath.join("-")}-child-${childIndex}`}
              loopName={loopName}
              item={child}
              itemPath={[...itemPath, childIndex]}
              lockedFields={lockedFields}
              onValueChange={onValueChange}
              onAddChild={onAddChild}
              onRemove={onRemove}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function LoopSection({
  loop,
  lockedFields,
  onToggleLocked,
  onItemValueChange,
  onAddItem,
  onRemoveItem,
  onAddChildItem,
  onToggleRichText,
}: LoopSectionProps) {
  const visibleFields = loop.fields.filter(
    (field) => !isTemplateControlField(field.name),
  );
  const lockedLoopFields = visibleFields.filter((field) => field.locked);
  const items = getLockedLoopItems(lockedFields, loop.name);

  return (
    <AccordionItem
      value={loop.name}
      className="overflow-hidden rounded-xl border bg-card shadow-sm"
    >
      <AccordionTrigger className="px-4 py-3 hover:bg-muted/30 hover:no-underline">
        <div className="flex items-center gap-3">
          <div className="rounded-md bg-muted p-1.5 text-muted-foreground">
            <Code className="size-4" />
          </div>
          <span className="text-sm font-semibold uppercase">
            {toHeaderCase(loop.name)}
          </span>
          <Badge
            variant="secondary"
            className="h-5 bg-muted-foreground/10 px-1.5 font-mono text-[10px]"
          >
            {visibleFields.length}
          </Badge>
        </div>
      </AccordionTrigger>

      <AccordionContent className="h-auto border-t border-border/50 bg-muted/5 pb-0">
        <div className="divide-y">
          {visibleFields.map((field) => (
            <FieldRow
              key={`${loop.name}-${field.name}`}
              name={toSafeHeaderCase(field.name)}
              locked={field.locked}
              systemValue=""
              isLoopField
              suppressInput
              richText={Boolean(field.richText)}
              onLockChange={(locked) =>
                onToggleLocked(loop.name, field.name, locked)
              }
              onRichTextChange={(richText) =>
                onToggleRichText(loop.name, field.name, richText)
              }
              onValueChange={() => {}}
            />
          ))}
        </div>

        {lockedLoopFields.length > 0 ? (
          <>
            {items.map((item, itemIndex) => (
              <LoopItemEditor
                key={`${loop.name}-item-${itemIndex}`}
                loopName={loop.name}
                item={item}
                itemPath={[itemIndex]}
                lockedFields={lockedLoopFields}
                onValueChange={onItemValueChange}
                onAddChild={onAddChildItem}
                onRemove={onRemoveItem}
              />
            ))}

            <div className="border-t border-border/50 px-4 py-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => onAddItem(loop.name)}
              >
                <Plus data-icon="inline-start" />
                Add Item
              </Button>
            </div>
          </>
        ) : null}
      </AccordionContent>
    </AccordionItem>
  );
}
