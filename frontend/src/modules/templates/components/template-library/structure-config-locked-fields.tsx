"use client";

import { Braces } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { Textarea } from "@/shared/components/ui/textarea";
import { Switch } from "@/shared/components/ui/switch";
import { isHtml } from "@/shared/utils/rich-text";
import { cn } from "@/shared/utils/utils";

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
  previousValue,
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
  previousValue?: string;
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
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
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
          {previousValue && previousValue !== systemValue ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-2 py-1.5">
              <span className="text-[11px] text-muted-foreground truncate flex-1">Previous: “{previousValue.slice(0, 80)}”</span>
              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] shrink-0" onClick={() => onValueChange(previousValue)}>
                Restore
              </Button>
            </div>
          ) : null}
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
