"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Filter, Printer, Search } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { Button } from "@/shared/components/ui/button";
import { CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { cardItem } from "@/shared/lib/animations";
import type {
  DeanStaffDashboardStatus,
  DeanStaffQueueItem,
} from "@/shared/lib/dean-staff";
import { cn } from "@/shared/lib/utils";

import {
  columns,
  DeanStaffQueueItemActions,
  DeanStaffQueueStatusBadge,
} from "./dean-staff-queue-table/columns";

type StatusFilter = DeanStaffDashboardStatus | "All";

const STATUS_OPTIONS: StatusFilter[] = ["All", "PC Approved", "Processing"];

export function DeanStaffQueueTable({
  items,
}: {
  items: DeanStaffQueueItem[];
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "All" && item.dashboardStatus !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.courseCode.toLowerCase().includes(query) ||
        item.courseTitle.toLowerCase().includes(query) ||
        item.facultyName.toLowerCase().includes(query)
      );
    });
  }, [items, searchQuery, statusFilter]);

  return (
    <motion.section
      variants={cardItem}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold text-foreground">
            Finalization Queue
          </h2>
          <p className="text-sm text-muted-foreground">
            Syllabi approved by Program Chair (PC) awaiting final document control.
          </p>
        </div>
      </div>

      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle className="text-base font-semibold text-foreground">
              Pending Documents
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search by course or faculty..."
                  aria-label="Search finalization queue by course or faculty"
                  className="h-8 w-56 border-border/70 bg-card/70 pl-8"
                />
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="border-border/70 bg-card/70"
                  >
                    <Filter data-icon="inline-start" />
                    Filter
                    {statusFilter !== "All" ? (
                      <span
                        data-icon="inline-end"
                        className="size-1.5 rounded-full bg-primary"
                      />
                    ) : null}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-44 gap-1 p-1.5">
                  {STATUS_OPTIONS.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className={cn(
                        "flex w-full cursor-pointer items-center rounded-md px-2 py-1.5 text-sm transition-colors",
                        statusFilter === status
                          ? "bg-muted font-medium text-foreground"
                          : "text-muted-foreground hover:bg-muted/60",
                      )}
                    >
                      {status}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
              <Button>
                <Printer data-icon="inline-start" />
                Batch Print
              </Button>
            </div>
          </div>
        }
      >
        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={filteredItems}
            emptyLabel="No finalization items."
            pageSize={5}
            animateRows
            paginationLabel={(start, end, total) =>
              `Showing ${start}–${end} of ${total} pending syllabi`
            }
          />
        </div>

        <div className="flex flex-col gap-3 p-4 md:hidden">
          {filteredItems.length ? (
            filteredItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-border/70 bg-card p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <CourseCodeBadge code={item.courseCode} color="primary" />
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.courseTitle}
                    </p>
                  </div>
                  <DeanStaffQueueStatusBadge status={item.dashboardStatus} />
                </div>
                <div className="mt-3 flex flex-col gap-1.5 text-sm">
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Faculty:{" "}
                    </span>
                    {item.facultyName || "Unassigned"}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Program:{" "}
                    </span>
                    {item.program}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Approved:{" "}
                    </span>
                    {item.approvalDate}
                  </p>
                </div>
                <div className="mt-3 flex justify-end">
                  <DeanStaffQueueItemActions item={item} />
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-border/70 bg-card py-8 text-center text-sm text-muted-foreground">
              No finalization items.
            </div>
          )}
        </div>
      </DataTableCard>
    </motion.section>
  );
}
