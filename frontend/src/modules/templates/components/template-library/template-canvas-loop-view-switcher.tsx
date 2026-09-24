"use client";

import { Layers, LayoutGrid } from "lucide-react";

import { cn } from "@/shared/utils/utils";

export function TemplateCanvasLoopViewSwitcher({
  mode,
  onChange,
}: {
  mode: "grid" | "stepper";
  onChange: (mode: "grid" | "stepper") => void;
}) {
  return (
    <div className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none mr-1">
      <button
        type="button"
        onClick={() => onChange("stepper")}
        className={cn(
          "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
          mode === "stepper"
            ? "bg-background text-foreground shadow-2xs font-semibold"
            : "text-muted-foreground hover:text-foreground",
        )}
        title="Focus Stepper Card View"
      >
        <Layers className="size-3" />
        <span>Focus Card</span>
      </button>
      <button
        type="button"
        onClick={() => onChange("grid")}
        className={cn(
          "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
          mode === "grid"
            ? "bg-background text-foreground shadow-2xs font-semibold"
            : "text-muted-foreground hover:text-foreground",
        )}
        title="Table Grid View"
      >
        <LayoutGrid className="size-3" />
        <span>Grid</span>
      </button>
    </div>
  );
}
