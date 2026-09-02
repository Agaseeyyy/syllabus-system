"use client";

import React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Layers,
  LayoutGrid,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/utils";

export interface FocusCardStepperProps {
  viewMode?: "stepper" | "grid";
  onViewModeChange?: (mode: "stepper" | "grid") => void;
  activeIndex: number;
  totalCount: number;
  onNavigate: (index: number) => void;
  onAddRow?: () => void;
  onRemoveRow?: (index: number) => void;
  canAddRow?: boolean;
  canRemoveRow?: boolean;
  entryLabel?: string;
  statsBadge?: React.ReactNode;
  extraControls?: React.ReactNode;
  readOnly?: boolean;
  className?: string;
}

export function FocusCardStepper({
  viewMode = "stepper",
  onViewModeChange,
  activeIndex,
  totalCount,
  onNavigate,
  onAddRow,
  onRemoveRow,
  canAddRow = true,
  canRemoveRow = true,
  entryLabel,
  statsBadge,
  extraControls,
  readOnly = false,
  className,
}: FocusCardStepperProps) {
  if (totalCount === 0) return null;

  const safeIndex = Math.min(Math.max(0, activeIndex), totalCount - 1);
  const displayLabel = entryLabel || `Entry ${safeIndex + 1} of ${totalCount}`;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2 text-xs select-none",
        className
      )}
    >
      {/* Left: Entry Indicator & Stats */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-semibold text-foreground text-xs truncate">
          {displayLabel}
        </span>
        {statsBadge}
      </div>

      {/* Right: Stepper Controls, View Switcher & Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {/* View Switcher: Focus Card vs Grid */}
        {onViewModeChange && (
          <div className="inline-flex items-center rounded-md border border-input bg-background/80 p-0.5 text-xs shadow-2xs">
            <button
              type="button"
              onClick={() => onViewModeChange("stepper")}
              className={cn(
                "flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer",
                viewMode === "stepper"
                  ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              title="Focus Card View"
            >
              <Layers className="size-3" />
              <span className="hidden sm:inline">Focus Card</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("grid")}
              className={cn(
                "flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer",
                viewMode === "grid"
                  ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              title="Table Grid View"
            >
              <LayoutGrid className="size-3" />
              <span className="hidden sm:inline">Grid</span>
            </button>
          </div>
        )}

        {extraControls}

        {/* Previous Button */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safeIndex <= 0}
          onClick={() => onNavigate(Math.max(0, safeIndex - 1))}
          className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
          title="Previous entry"
        >
          <ChevronLeft className="size-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </Button>

        {/* Jump Selector: Pills (<= 8 items) or Dropdown (> 8 items) */}
        {totalCount <= 8 ? (
          <div className="flex items-center gap-1">
            {Array.from({ length: totalCount }).map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() => onNavigate(dotIdx)}
                className={cn(
                  "size-6 rounded text-[11px] font-medium transition-all cursor-pointer",
                  dotIdx === safeIndex
                    ? "bg-primary text-primary-foreground font-bold shadow-xs"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {dotIdx + 1}
              </button>
            ))}
          </div>
        ) : (
          <select
            value={safeIndex}
            onChange={(e) => onNavigate(Number(e.target.value))}
            className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground cursor-pointer font-medium"
          >
            {Array.from({ length: totalCount }).map((_, optIdx) => (
              <option key={optIdx} value={optIdx}>
                Entry {optIdx + 1} of {totalCount}
              </option>
            ))}
          </select>
        )}

        {/* Next Button */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safeIndex >= totalCount - 1}
          onClick={() => onNavigate(Math.min(totalCount - 1, safeIndex + 1))}
          className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
          title="Next entry"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="size-3.5" />
        </Button>

        {/* Remove Current Row Action */}
        {!readOnly && onRemoveRow && canRemoveRow && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onRemoveRow(safeIndex)}
            className="size-7 text-muted-foreground hover:text-destructive cursor-pointer"
            title="Delete this entry"
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}

        {/* Add Row Action */}
        {!readOnly && onAddRow && canAddRow && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddRow}
            className="h-7 px-2.5 text-xs font-medium cursor-pointer gap-1 border-dashed"
            title="Add entry"
          >
            <Plus className="size-3" />
            <span className="hidden sm:inline">Add Entry</span>
          </Button>
        )}
      </div>
    </div>
  );
}
