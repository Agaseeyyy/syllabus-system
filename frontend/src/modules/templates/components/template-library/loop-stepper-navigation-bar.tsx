"use client";

import type { Dispatch, SetStateAction } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";

export function LoopStepperNavigationBar({
  loopName,
  itemCount,
  activeRowIndex,
  lockedCount,
  editableCount,
  setLoopActiveIndex,
  onRemoveItem,
}: {
  loopName: string;
  itemCount: number;
  activeRowIndex: number;
  lockedCount: number;
  editableCount: number;
  setLoopActiveIndex: Dispatch<SetStateAction<Record<string, number>>>;
  onRemoveItem: (loopName: string, path: number[]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-4 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-foreground text-xs">
          Row {activeRowIndex + 1} of {itemCount}
        </span>
        <Badge variant="outline" className="text-xs px-1.5 py-0">
          {lockedCount} fixed · {editableCount} editable
        </Badge>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={activeRowIndex <= 0}
          onClick={() =>
            setLoopActiveIndex((prev) => ({
              ...prev,
              [loopName]: Math.max(0, activeRowIndex - 1),
            }))
          }
          className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
        >
          <ChevronLeft className="size-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </Button>

        {/* Jump Pills (<= 8 items) or Dropdown (> 8 items) */}
        {itemCount <= 8 ? (
          <div className="flex items-center gap-1">
            {Array.from({ length: itemCount }, (_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() =>
                  setLoopActiveIndex((prev) => ({
                    ...prev,
                    [loopName]: dotIdx,
                  }))
                }
                className={cn(
                  "size-6 rounded text-xs font-medium transition-all cursor-pointer",
                  dotIdx === activeRowIndex
                    ? "bg-primary text-primary-foreground shadow-2xs font-bold"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {dotIdx + 1}
              </button>
            ))}
          </div>
        ) : (
          <select
            value={activeRowIndex}
            onChange={(e) =>
              setLoopActiveIndex((prev) => ({
                ...prev,
                [loopName]: Number(e.target.value),
              }))
            }
            className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground cursor-pointer font-medium"
          >
            {Array.from({ length: itemCount }, (_, optIdx) => (
              <option key={optIdx} value={optIdx}>
                Row {optIdx + 1} of {itemCount}
              </option>
            ))}
          </select>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={activeRowIndex >= itemCount - 1}
          onClick={() =>
            setLoopActiveIndex((prev) => ({
              ...prev,
              [loopName]: Math.min(itemCount - 1, activeRowIndex + 1),
            }))
          }
          className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="size-3.5" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            onRemoveItem(loopName, [activeRowIndex]);
            if (activeRowIndex >= itemCount - 1) {
              setLoopActiveIndex((prev) => ({
                ...prev,
                [loopName]: Math.max(0, itemCount - 2),
              }));
            }
          }}
          className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer ml-1"
          title="Delete this entry"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
