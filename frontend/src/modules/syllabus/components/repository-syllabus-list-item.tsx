"use client";

import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/utils";
import type { RepositoryItem } from "@/modules/repository";

export type { RepositoryItem };

export function RepositorySyllabusListItem({
  item,
  isSelected,
  onSelect,
}: {
  item: RepositoryItem;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "w-full text-left p-3 rounded-lg border text-xs transition-all cursor-pointer",
        isSelected
          ? "bg-primary text-primary-foreground border-primary shadow-xs"
          : "bg-card hover:bg-accent/60 border-border text-foreground",
      )}
    >
      <div className="font-semibold text-sm truncate">
        {item.courseCode} — {item.title}
      </div>
      <div
        className={cn(
          "flex items-center gap-2 mt-2 text-xs",
          isSelected ? "text-primary-foreground/90" : "text-muted-foreground",
        )}
      >
        <Badge
          variant={isSelected ? "secondary" : "outline"}
          size="sm" normal
        >
          {item.academicYear}
        </Badge>
        <span className="truncate">{item.semester || item.programs?.[0]?.name || ""}</span>
      </div>
    </button>
  );
}
