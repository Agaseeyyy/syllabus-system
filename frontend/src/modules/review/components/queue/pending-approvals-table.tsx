"use client";

import { useMemo, useState } from "react";
import {
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { ArrowUpDown, Search } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { RefreshCw, CheckCircle, Eye } from "lucide-react";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { type ReviewQueueItem } from "@/modules/review/types/queue";
import { columns } from "@/modules/review/utils/pending-approvals-columns";

interface PendingApprovalsTableProps {
  items?: ReviewQueueItem[];
  newCount?: number;
  facultyFilter?: string | null;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingApprovalsTable({
  items = [],
  newCount = 0,
  facultyFilter = null,
}: PendingApprovalsTableProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sortDesc, setSortDesc] = useState(false);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    let result = items;
    if (q) {
      result = items.filter(
        (item) =>
          item.facultyName.toLowerCase().includes(q) ||
          item.courseCode.toLowerCase().includes(q) ||
          item.courseTitle.toLowerCase().includes(q),
      );
    }
    if (sortDesc) {
      result = [...result].sort(
        (a, b) => b.submissionDate.localeCompare(a.submissionDate),
      );
    }
    return result;
  }, [items, query, sortDesc]);

  return (
    <div>
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-semibold text-foreground">
                  Pending Approvals
                </CardTitle>
                {items.length > 0 ? (
                  <Badge
                    variant="outline"
                    className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
                  >
                    {newCount} awaiting review
                  </Badge>
                ) : null}
              </div>

              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Sort by submission date"
                      onClick={() => setSortDesc((v) => !v)}
                      className={sortDesc ? "text-primary" : undefined}
                    >
                      <ArrowUpDown />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent sideOffset={8}>
                    {sortDesc ? "Oldest first" : "Newest first"}
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Refresh"
                      onClick={() => router.refresh()}
                    >
                      <RefreshCw />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent sideOffset={8}>Refresh</TooltipContent>
                </Tooltip>
              </div>
            </div>
            {facultyFilter ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                <span className="text-foreground">
                  Showing syllabi for{" "}
                  <span className="font-medium">{facultyFilter}</span>
                </span>
                <Link
                  href="/program-chair/review-queue"
                  className="text-xs font-medium text-primary hover:text-primary/80"
                >
                  Clear filter
                </Link>
              </div>
            ) : null}
            <InputGroup className="w-full lg:w-80">
              <InputGroupAddon>
                <InputGroupText>
                  <Search />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search by faculty or course..."
                aria-label="Search queue"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </InputGroup>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={filteredItems}
          emptyLabel="No syllabi awaiting review."
          pageSize={10}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t}`}
          onRowClick={(row) => {
            router.push(`/program-chair/review-queue/${row.original.id}`);
          }}
          renderRowContextMenu={(row) => (
            <ContextMenuContent className="w-48">
              <ContextMenuItem
                onClick={() =>
                  router.push(`/program-chair/review-queue/${row.original.id}`)
                }
              >
                <CheckCircle className="size-3.5" />
                <span>Review Syllabus</span>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() =>
                  router.push(`/instructors/syllabi-list/${row.original.id}`)
                }
              >
                <Eye className="size-3.5" />
                <span>Open Full View</span>
              </ContextMenuItem>
            </ContextMenuContent>
          )}
        />
      </DataTableCard>
    </div>
  );
}
