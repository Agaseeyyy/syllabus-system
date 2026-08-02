"use client";

import {
  CalendarRange,
  Download,
  Printer,
} from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";

export function QueueToolbar({ pendingCount = 0 }: { pendingCount?: number }) {
  return (
    <DataViewToolbar
      start={
        <>
          <Select defaultValue="all">
            <SelectTrigger className="border-border/70 bg-card/70" aria-label="Filter by program">
              <SelectValue placeholder="Program: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">Program: All</SelectItem>
                <SelectItem value="bscs">BSCS</SelectItem>
                <SelectItem value="bsit">BSIT</SelectItem>
                <SelectItem value="bsis">BSIS</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Button variant="outline" className="border-border/70 bg-card/70">
            <CalendarRange data-icon="inline-start" />
            Date Range
          </Button>

          {pendingCount !== undefined && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="hidden h-5 w-px bg-border sm:block" />
              <span className="font-medium">{pendingCount} Documents Pending</span>
            </div>
          )}
        </>
      }
      end={
        <>
          <Button
            variant="outline"
            className="border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
          >
            <Download data-icon="inline-start" />
            Export List
          </Button>

          <Button>
            <Printer data-icon="inline-start" />
            Batch Format
          </Button>
        </>
      }
    />
  );
}