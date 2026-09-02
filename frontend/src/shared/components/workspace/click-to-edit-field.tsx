"use client";

import React, { useState, useMemo } from "react";
import { Lock, Users, Pencil, Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { cn } from "@/shared/utils/utils";

export interface ClickToEditFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  fieldId?: string;
  placeholder?: string;
  isFixed?: boolean;
  isLockedByOther?: boolean;
  lockedByName?: string;
  hasAiDiff?: boolean;
  onAcceptAi?: () => void;
  onRejectAi?: () => void;
  isGeneratingAi?: boolean;
  extraHeaderActions?: React.ReactNode;
  readOnly?: boolean;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function ClickToEditField({
  value,
  onChange,
  label,
  fieldId,
  placeholder,
  isFixed = false,
  isLockedByOther = false,
  lockedByName,
  hasAiDiff = false,
  onAcceptAi,
  onRejectAi,
  isGeneratingAi = false,
  extraHeaderActions,
  readOnly = false,
  className,
  onFocus,
  onBlur,
}: ClickToEditFieldProps) {
  const [isEditing, setIsEditing] = useState(false);
  const strVal = String(value ?? "");
  const hasTable = strVal.includes("<table");
  const isLongField =
    label.toLowerCase().includes("description") ||
    strVal.length > 250;
  const isNonEditable = isFixed || isLockedByOther || readOnly;

  const fontFamily = useTemplateFont();
  const displayHtml = useMemo(() => {
    if (!strVal || strVal === "<p></p>") return "";
    return cleanHtmlForDisplay(strVal);
  }, [strVal]);

  return (
    <div
      id={fieldId ? `field-${fieldId}` : undefined}
      onFocus={onFocus}
      onClick={onFocus}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border/80 p-3 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
        (hasTable || isLongField) && "col-span-full sm:col-span-2 lg:col-span-3",
        isFixed && "border-border/60 bg-muted/20",
        isLockedByOther && "border-amber-500/30 bg-amber-500/5",
        isEditing && "ring-2 ring-primary/40 border-primary/50",
        className
      )}
    >
      {/* Field Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
        <label className="text-xs sm:text-sm font-semibold text-foreground truncate min-w-0 flex-1">
          {label}
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          {extraHeaderActions}

          {/* Fixed Badge */}
          {isFixed && (
            <Badge
              variant="outline"
              className="h-5 px-1.5 text-[10px] font-medium border-muted-foreground/30 text-muted-foreground gap-1"
            >
              <Lock className="size-2.5" />
              <span>Fixed</span>
            </Badge>
          )}

          {/* Collaborative SSE Lock Presence */}
          {isLockedByOther && (
            <Badge
              variant="outline"
              className="h-5 px-1.5 text-[10px] font-semibold border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10 gap-1"
            >
              <Users className="size-2.5" />
              <span>Locked by {lockedByName || "another instructor"}</span>
            </Badge>
          )}

          {/* AI Suggestion Accept/Reject */}
          {hasAiDiff && !isNonEditable && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onAcceptAi}
                className="h-6 px-2 text-[11px] font-medium border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 cursor-pointer gap-1"
                title="Accept AI Suggestion"
              >
                <Check className="size-3" />
                <span>Accept</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onRejectAi}
                className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer"
                title="Reject AI Suggestion"
              >
                <X className="size-3" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Field Content Body */}
      <div className="flex flex-col gap-1.5 pt-0.5">
        {isNonEditable ? (
          <div className="min-h-10 px-3 py-2 rounded-md border border-border/40 bg-muted/20 text-xs sm:text-sm text-foreground/80">
            {displayHtml ? (
              <div
                className="text-xs sm:text-sm text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline"
                style={fontFamily ? { fontFamily } : undefined}
                dangerouslySetInnerHTML={{ __html: displayHtml }}
              />
            ) : (
              <span className="text-muted-foreground italic text-xs">
                {isFixed ? "Fixed by institutional template." : isLockedByOther ? `Being edited by ${lockedByName || "another instructor"}...` : "No content."}
              </span>
            )}
          </div>
        ) : isEditing || hasTable ? (
          <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
            <RichTextEditor
              value={strVal}
              onChange={onChange}
              onBlur={() => {
                if (!hasTable) setIsEditing(false);
                onBlur?.();
              }}
              placeholder={placeholder || `Enter ${label.toLowerCase()}...`}
              variant="inline"
              showToolbar="external"
              fieldLabel={label}
              autofocus={!hasTable ? "end" : false}
              className="min-h-10 bg-background border-0"
            />
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              setIsEditing(true);
              onFocus?.();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsEditing(true);
                onFocus?.();
              }
            }}
            className={cn(
              "group/cell min-h-10 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40",
              !displayHtml && "text-muted-foreground/60 italic text-xs"
            )}
            title="Click to edit"
          >
            {displayHtml ? (
              <div
                className="text-xs sm:text-sm text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0"
                style={fontFamily ? { fontFamily } : undefined}
                dangerouslySetInnerHTML={{ __html: displayHtml }}
              />
            ) : (
              <span className="flex items-center gap-1.5 opacity-70 text-xs text-muted-foreground">
                <Pencil className="size-3.5 shrink-0" />
                <span>Click to enter {label.toLowerCase()}...</span>
              </span>
            )}
            <Pencil className="size-3.5 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
          </div>
        )}
      </div>
    </div>
  );
}
