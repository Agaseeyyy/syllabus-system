"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { RefreshCw, CheckCircle, Eye, Info } from "lucide-react";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/utils/utils";

import {
  type ReviewQueueItem,
  type ReviewQueueScope,
  type ReviewQueueStatsData,
} from "@/modules/review/types/queue";
import { columns } from "@/modules/review/utils/pending-approvals-columns";

const QUEUE_BASE_PATH = "/program-chair/review-queue";

/** Sentinel select value for "no program filter". */
const ALL_PROGRAMS = "__all__";

const STATUS_TABS = [
  { value: "pending", label: "Pending" },
  { value: "revision", label: "Revision Needed" },
  { value: "approved", label: "Approved" },
  { value: "all", label: "All" },
] as const;

type StatusFilter = (typeof STATUS_TABS)[number]["value"];

interface PendingApprovalsTableProps {
  items: ReviewQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  statusFilter: StatusFilter;
  query: string;
  sort: "asc" | "desc";
  facultyFilter: string | null;
  programFilter?: string | null;
  stats: ReviewQueueStatsData;
  scope?: ReviewQueueScope;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingApprovalsTable({
  items,
  total,
  page,
  pageSize,
  statusFilter,
  query,
  sort,
  facultyFilter,
  programFilter,
  stats,
  scope,
}: PendingApprovalsTableProps) {
  const router = useRouter();
  const [queryDraft, setQueryDraft] = useState(query);

  // All filters live in the URL; the server component refetches per page.
  function buildHref(overrides: Record<string, string | undefined>) {
    const params = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      status: statusFilter !== "pending" ? statusFilter : undefined,
      q: query || undefined,
      sort: sort !== "desc" ? sort : undefined,
      faculty: facultyFilter ?? undefined,
      program: programFilter ?? undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `${QUEUE_BASE_PATH}?${qs}` : QUEUE_BASE_PATH;
  }

  const pushHref = (overrides: Record<string, string | undefined>) =>
    router.push(buildHref(overrides));

  // Debounced search: push the q param once typing settles. Filter changes
  // reset to page 1 by dropping the page param.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (queryDraft.trim() !== query) {
        pushHref({ q: queryDraft.trim() || undefined });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryDraft]);

  const tabCounts: Record<StatusFilter, number> = {
    pending: stats.pendingCount,
    revision: stats.underRevisionCount,
    approved: stats.approvedYtdCount,
    all:
      stats.pendingCount + stats.underRevisionCount + stats.approvedYtdCount,
  };

  const programOptions = scope?.programNames ?? [];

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
                {stats.pendingCount > 0 ? (
                  <Badge
                    variant="outline"
                    className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
                  >
                    {stats.pendingCount} awaiting review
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
                      onClick={() =>
                        pushHref({
                          sort: sort === "desc" ? "asc" : undefined,
                        })
                      }
                      className={sort === "asc" ? "text-primary" : undefined}
                    >
                      <ArrowUpDown />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent sideOffset={8}>
                    {sort === "desc" ? "Oldest first" : "Newest first"}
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

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-card/50 p-1">
              {STATUS_TABS.map((tab) => (
                <Link
                  key={tab.value}
                  href={buildHref({
                    status: tab.value !== "pending" ? tab.value : undefined,
                  })}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    statusFilter === tab.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {tab.label}
                  <span className="ml-1.5 text-xs opacity-70">
                    {tabCounts[tab.value]}
                  </span>
                </Link>
              ))}
            </div>

            {facultyFilter ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                <span className="text-foreground">
                  Showing syllabi for{" "}
                  <span className="font-medium">{facultyFilter}</span>
                </span>
                <Link
                  href={QUEUE_BASE_PATH}
                  className="text-xs font-medium text-primary hover:text-primary/80"
                >
                  Clear filter
                </Link>
              </div>
            ) : null}

            {scope?.unscoped ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="size-3.5 shrink-0" />
                No program is assigned to your account yet, so there is nothing
                to review. An administrator can assign your program from Admin
                &rarr; Users.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <InputGroup className="w-full min-w-0 sm:w-80">
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search by faculty or course..."
                  aria-label="Search queue"
                  value={queryDraft}
                  onChange={(e) => setQueryDraft(e.target.value)}
                />
              </InputGroup>

              {programOptions.length ? (
                <Select
                  value={programFilter ?? ALL_PROGRAMS}
                  onValueChange={(value) =>
                    pushHref({
                      program: value === ALL_PROGRAMS ? undefined : value,
                    })
                  }
                >
                  <SelectTrigger
                    aria-label="Filter by program"
                    className="w-full min-w-0 sm:w-56"
                  >
                    <SelectValue placeholder="All Programs" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_PROGRAMS}>All Programs</SelectItem>
                    {programOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No syllabi awaiting review."
          manualPagination
          rowCount={total}
          pagination={{ pageIndex: page - 1, pageSize }}
          onPaginationChange={(updater) => {
            const next =
              typeof updater === "function"
                ? updater({ pageIndex: page - 1, pageSize })
                : updater;
            pushHref({ page: String(next.pageIndex + 1) });
          }}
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
