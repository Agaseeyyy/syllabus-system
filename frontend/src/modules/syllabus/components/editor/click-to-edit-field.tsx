"use client";

import React, { useState, useMemo } from "react";
import { Lock, Users, Pencil, Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { useTemplateFont } from "@/shared/components/forms/template-font-context";
import { useAnnotationDimensions } from "@/shared/components/forms/annotation-dimensions-context";
import { cleanHtmlForDisplay, getImportedListDisplayOrigin } from "@/shared/utils/rich-text";
import { withAnnotationPaletteClasses } from "@syllabus-system/shared";
import { cn } from "@/shared/utils/utils";

export interface ClickToEditFieldProps {
  defaultAlignment?: "left" | "center" | "right" | "justify";
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** Grid views already show the column header, so the in-cell label is redundant there. */
  hideFieldLabel?: boolean;
  fieldId?: string;
  placeholder?: string;
  isFixed?: boolean;
  isAutoFilled?: boolean;
  isLockedByOther?: boolean;
  lockedByName?: string;
  hasAiDiff?: boolean;
  onAcceptAi?: () => void;
  onRejectAi?: () => void;
  extraHeaderActions?: React.ReactNode;
  extraFooter?: React.ReactNode;
  readOnly?: boolean;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function ClickToEditField({
  value,
  onChange,
  label,
  hideFieldLabel = false,
  fieldId,
  placeholder,
  isFixed = false,
  isAutoFilled = false,
  isLockedByOther = false,
  lockedByName,
  hasAiDiff = false,
  onAcceptAi,
  onRejectAi,
  extraHeaderActions,
  extraFooter,
  readOnly = false,
  className,
  onFocus,
  onBlur,
  defaultAlignment,
}: ClickToEditFieldProps) {
  const [isEditing, setIsEditing] = useState(false);
  const strVal = String(value ?? "");
  const hasTable = strVal.includes("<table");
  const isNonEditable = isFixed || isLockedByOther || readOnly;

  const fontFamily = useTemplateFont();
  const annotationDimensions = useAnnotationDimensions();
  const showFieldHeader = !hideFieldLabel || Boolean(extraHeaderActions) || isAutoFilled
    || isFixed || isLockedByOther || (hasAiDiff && !isNonEditable);
  const displayHtml = useMemo(() => {
    if (!strVal || strVal === "<p></p>") return "";
    return withAnnotationPaletteClasses(cleanHtmlForDisplay(strVal), annotationDimensions);
  }, [strVal, annotationDimensions]);

  return (
    <div
      id={fieldId ? `field-${fieldId}` : undefined}
      style={{ "--field-text-align": defaultAlignment, "--list-display-origin": `${getImportedListDisplayOrigin(strVal)}pt` } as React.CSSProperties}
      onFocus={onFocus}
      onClick={onFocus}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
        hasTable && "col-span-full sm:col-span-2 lg:col-span-3",
        isFixed && "border-border/60 bg-muted/20",
        isLockedByOther && "border-warning/30 bg-warning/5",
        isEditing && "ring-2 ring-primary/40 border-primary/50",
        className,
      )}
    >
      {/* Field Header */}
      {showFieldHeader && <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
        {!hideFieldLabel && (
          <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
            {label}
          </label>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {extraHeaderActions}
          {isAutoFilled && <Badge variant="outline" size="sm">Auto-filled</Badge>}

          {/* Fixed Badge */}
          {isFixed && (
            <Badge variant="muted" size="sm">
              <Lock className="size-2.5" />
              <span>Fixed</span>
            </Badge>
          )}

          {/* Collaborative SSE Lock Presence */}
          {isLockedByOther && (
            <Badge variant="outline" size="sm" semibold tint="chart-3">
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
                variant="soft-success"
                onClick={onAcceptAi}
                className="h-6 cursor-pointer"
                title="Accept AI Suggestion"
              >
                <Check className="size-3" />
                <span>Accept</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="quiet-destructive"
                onClick={onRejectAi}
                className="h-6 cursor-pointer"
                title="Reject AI Suggestion"
              >
                <X className="size-3" />
              </Button>
            </div>
          )}
        </div>
      </div>}

      {/* Field Content Body */}
      <div className="flex flex-col gap-1.5 pt-0.5">
        {isNonEditable ? (
          <div className="min-h-12 px-3 py-2 rounded-md border border-border/40 bg-muted/20 text-xs text-foreground/80">
            {displayHtml ? (
              <div
                className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line font-(family-name:--rich-font) [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                style={fontFamily ? ({ "--rich-font": fontFamily } as React.CSSProperties) : undefined}
                dangerouslySetInnerHTML={{ __html: displayHtml }}
              />
            ) : (
              <span className="text-muted-foreground italic text-xs">
                {isFixed
                  ? "Fixed by institutional template."
                  : isLockedByOther
                    ? `Being edited by ${lockedByName || "another instructor"}...`
                    : "No content."}
              </span>
            )}
          </div>
        ) : isEditing || hasTable ? (
          <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
            <RichTextEditor
              defaultAlignment={defaultAlignment}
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
              className="min-h-12 bg-background border-0"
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
              "group/cell min-h-12 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40",
              !displayHtml && "text-muted-foreground/60 italic text-xs",
            )}
            title="Click to edit"
          >
            {displayHtml ? (
              <div
                className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line font-(family-name:--rich-font) [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
                style={fontFamily ? ({ "--rich-font": fontFamily } as React.CSSProperties) : undefined}
                dangerouslySetInnerHTML={{ __html: displayHtml }}
              />
            ) : (
              <span className="flex items-center gap-1.5 opacity-70 text-xs text-muted-foreground">
                <Pencil className="size-3 shrink-0" />
                <span>Click to enter {label.toLowerCase()}...</span>
              </span>
            )}
            <Pencil className="size-3 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
          </div>
        )}
      </div>
      {extraFooter}
    </div>
  );
}
