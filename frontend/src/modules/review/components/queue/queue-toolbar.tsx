"use client";

import { Search } from "lucide-react";

import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";

type QueueToolbarProps = {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  selectedProgram: string;
  onProgramChange: (value: string) => void;
  programs: string[];
  pendingCount: number;
};

export function QueueToolbar({
  searchQuery,
  onSearchQueryChange,
  selectedProgram,
  onProgramChange,
  programs,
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

          <Select value={selectedProgram} onValueChange={onProgramChange}>
            <SelectTrigger aria-label="Filter by program">
              <SelectValue placeholder="Program: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Program: All</SelectItem>
              {programs.map((program) => (
                <SelectItem key={program} value={program}>
                  {program}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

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
