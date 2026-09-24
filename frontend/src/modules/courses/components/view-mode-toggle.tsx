"use client";

import { LayoutGrid, List } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

/**
 * List/grid segmented control shared by the admin course and curricula views.
 * Presentational only — the owning view keeps the `viewMode` state.
 */
export function ViewModeToggle({
  viewMode,
  onViewModeChange,
}: {
  viewMode: "grid" | "list";
  onViewModeChange: (mode: "grid" | "list") => void;
}) {
  return (
    <div className="flex items-center border rounded-lg p-0.5 bg-card/25 shrink-0 select-none">
      <Button
        type="button"
        variant={viewMode === "list" ? "secondary" : "ghost"}
        size="sm"
        onClick={() => onViewModeChange("list")}
        className="h-8 w-8 p-0 rounded-md"
        title="Table View"
      >
        <List className="size-4 text-muted-foreground" />
      </Button>
      <Button
        type="button"
        variant={viewMode === "grid" ? "secondary" : "ghost"}
        size="sm"
        onClick={() => onViewModeChange("grid")}
        className="h-8 w-8 p-0 rounded-md"
        title="Grid View"
      >
        <LayoutGrid className="size-4 text-muted-foreground" />
      </Button>
    </div>
  );
}
