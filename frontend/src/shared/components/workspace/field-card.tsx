"use client";

import React from "react";
import { Lock, Users, Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { cn } from "@/shared/utils/utils";

export interface FieldCardProps {
  label: string;
  fieldId?: string;
  isFixed?: boolean;
  isLockedByOther?: boolean;
  lockedByName?: string;
  hasAiDiff?: boolean;
  onAcceptAi?: () => void;
  onRejectAi?: () => void;
  isGeneratingAi?: boolean;
  extraHeaderActions?: React.ReactNode;
  children: React.ReactNode;
  readOnly?: boolean;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function FieldCard({
  label,
  fieldId,
  isFixed = false,
  isLockedByOther = false,
  lockedByName,
  hasAiDiff = false,
  onAcceptAi,
  onRejectAi,
  isGeneratingAi = false,
  extraHeaderActions,
  children,
  readOnly = false,
  className,
  onFocus,
  onBlur,
}: FieldCardProps) {
  return (
    <div
      id={fieldId ? `field-card-${fieldId}` : undefined}
      onFocus={onFocus}
      onClick={onFocus}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border/80 bg-card/60 p-3.5 shadow-2xs transition-colors col-span-1 min-w-0 max-w-full overflow-hidden",
        hasAiDiff && "col-span-full sm:col-span-2 lg:col-span-3",
        isLockedByOther && "border-amber-500/30 bg-amber-500/5",
        isFixed && "border-border/60 bg-muted/20",
        className
      )}
    >
      {/* Field Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <label className="text-xs sm:text-sm font-semibold text-foreground truncate">
            {label}
          </label>

          {/* Fixed Template Badge */}
          {isFixed && (
            <Badge
              variant="outline"
              className="h-4 px-1 text-[9px] font-medium border-muted-foreground/30 text-muted-foreground"
            >
              <Lock className="size-2 mr-0.5" />
              Fixed by Template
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
        </div>

        {/* Right Header Actions (Citation Switcher, AI Suggestion Accept/Reject) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {extraHeaderActions}

          {/* Pending AI Review Buttons */}
          {hasAiDiff && !readOnly && !isLockedByOther && (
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

          {isGeneratingAi && (
            <span className="flex items-center gap-1 text-[11px] text-primary font-medium">
              <Spinner className="size-3 text-primary" />
              <span>AI drafting...</span>
            </span>
          )}
        </div>
      </div>

      {/* Field Content */}
      <div className={cn("relative min-w-0", (isLockedByOther || readOnly) && "pointer-events-none opacity-85")}>
        {children}
      </div>
    </div>
  );
}
