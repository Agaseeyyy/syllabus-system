"use client";

import { Search } from "lucide-react";

import { Input } from "@/shared/components/ui/input";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";

type QueueToolbarProps = {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  pendingCount: number;
};

export function QueueToolbar({
  searchQuery,
  onSearchQueryChange,
  pendingCount,
}: QueueToolbarProps) {
  return (
    <DataViewToolbar
      start={
        <>
          <div className="flex w-full items-center gap-2 sm:w-64">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              placeholder="Search by code, title, or faculty..."
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
            />
          </div>

          {pendingCount > 0 && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="hidden h-5 w-px bg-border sm:block" />
              <span className="font-medium">
                {pendingCount} awaiting check
              </span>
            </div>
          )}
        </>
      }
    />
  );
}
