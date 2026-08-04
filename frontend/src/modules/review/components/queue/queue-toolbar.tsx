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
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by code, title, or faculty..."
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className="bg-card/25 pl-9"
            />
          </div>

          <Select value={selectedProgram} onValueChange={onProgramChange}>
            <SelectTrigger
              className="border-border/70 bg-card/70"
              aria-label="Filter by program"
            >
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
