"use client";

import { Braces, Code, Plus, Trash2 } from "lucide-react";

import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/rich-text-editor";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { isHtml } from "@/utils/rich-text";
import { cn, toSafeHeaderCase } from "@/lib/utils";
import { type TemplateStructure } from "../type";
import { toHeaderCase } from "js-convert-case";

export type LockedLoopItem = {
  [key: string]: string | LockedLoopItem[] | undefined;
  children?: LockedLoopItem[];
};
export type LockedFieldsState = Record<string, string | LockedLoopItem[]>;

export function createEmptyLoopItem(
  fields: TemplateStructure["loops"][number]["fields"],
) {
  return fields.reduce<LockedLoopItem>((item, field) => {
    if (field.locked) {
      item[field.name] = "";
    }

    return item;
  }, {});
}

export function getLockedLoopItems(
  lockedFields: LockedFieldsState,
  loopName: string,
): LockedLoopItem[] {
  const value = lockedFields[loopName];
  return Array.isArray(value) ? value : [];
}

function getLoopItemChildren(item: LockedLoopItem) {
  return Array.isArray(item.children) ? item.children : [];
}

function getLoopItemLabel(itemPath: number[]) {
  return `Item ${itemPath.map((index) => index + 1).join(".")}`;
}

export function SectionHeading({ title }: { title: string }) {
  return (
    <h4 className="px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {title}
    </h4>
  );
}

export function FieldRow({
  name,
  locked,
  systemValue,
  onLockChange,
  onValueChange,
  onRichTextChange,
  isLoopField = false,
  suppressInput = false,
  richText = false,
}: {
  name: string;
  locked: boolean;
  systemValue: string;
  onLockChange: (locked: boolean) => void;
  onValueChange: (value: string) => void;
  onRichTextChange?: (richText: boolean) => void;
  isLoopField?: boolean;
  suppressInput?: boolean;
  richText?: boolean;
}) {
  return (
    <div
      className={cn(
        "p-4 transition-colors",
        locked ? "bg-primary/5" : "hover:bg-muted/10",
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              "shrink-0 rounded-md p-2 transition-colors",
              locked
                ? "bg-primary/20 text-primary"
                : "bg-muted text-muted-foreground",
            )}
          >
            <Braces className="size-4" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-sm font-medium leading-tight text-foreground">
              {name}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {locked ? "System Controlled" : "User Editable"}
            </span>
          </div>
        </div>

        <Switch
          checked={locked}
          onCheckedChange={onLockChange}
          aria-label={`Toggle lock for ${name}`}
        />
      </div>

      {locked && onRichTextChange ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">
            Rich text
          </span>
          <Switch
            checked={richText}
            onCheckedChange={onRichTextChange}
            aria-label={`Toggle rich text for ${name}`}
          />
        </div>
      ) : null}

      {locked && !suppressInput ? (
        <div className="mt-4 flex flex-col gap-3">
          <Field>
            <FieldLabel className="sr-only">System Value</FieldLabel>
            {richText || isHtml(systemValue) ? (
              <RichTextEditor
                value={systemValue}
                onChange={onValueChange}
                placeholder={
                  isLoopField
                    ? `System path for ${name}...`
                    : "Enter system value mapping..."
                }
                className="max-w-prose"
              />
            ) : (
              <Textarea
                placeholder={
                  isLoopField
                    ? `System path for ${name}...`
                    : "Enter system value mapping..."
                }
                value={systemValue}
                onChange={(event) => onValueChange(event.target.value)}
                className="min-h-0 max-w-prose bg-background text-sm resize-none"
              />
            )}
            <FieldDescription className="sr-only">
              System value for {name}
            </FieldDescription>
          </Field>
        </div>
      ) : null}

      {locked && suppressInput ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Values for this field are configured per loop item below.
        </p>
      ) : null}
    </div>
  );
}

export function LoopItemEditor({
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
  onValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemove: (loopName: string, itemPath: number[]) => void;
}) {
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
}: {
  loop: TemplateStructure["loops"][number];
  lockedFields: LockedFieldsState;
  onToggleLocked: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  onItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onAddChildItem: (loopName: string, itemPath: number[]) => void;
  onToggleRichText: (
    loopName: string,
    fieldName: string,
    richText: boolean,
  ) => void;
}) {
  const lockedLoopFields = loop.fields.filter((field) => field.locked);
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
            {loop.fields.length}
          </Badge>
        </div>
      </AccordionTrigger>

      <AccordionContent className="h-auto border-t border-border/50 bg-muted/5 pb-0">
        <div className="divide-y">
          {loop.fields.map((field) => (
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
