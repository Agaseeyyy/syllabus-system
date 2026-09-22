"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpDown, RefreshCw, Search } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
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
import { CheckCircle, Eye, Info } from "lucide-react";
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

import {
  type ReviewQueueItem,
  type ReviewQueueScope,
  type ReviewStatusFilter,
} from "@/modules/review/types/queue";
import { columns } from "@/modules/review/utils/pending-approvals-columns";
import {
  REVIEW_QUEUE_BASE_PATH,
  buildReviewQueueHref,
} from "@/modules/review/utils/review-queue-href";

/** Sentinel select value for "no program filter". */
const ALL_PROGRAMS = "__all__";

interface PendingApprovalsTableProps {
  items: ReviewQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  statusFilter: ReviewStatusFilter;
  query: string;
  sort: "asc" | "desc";
  facultyFilter: string | null;
  programFilter?: string | null;
  scope?: ReviewQueueScope;
  /** Server-rendered card header (title, awaiting-review badge, status tabs).
   * Links carry the active filters, so it needs no client state. */
  header: React.ReactNode;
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
  scope,
  header,
}: PendingApprovalsTableProps) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [queryDraft, setQueryDraft] = useState(query);

  // All filters live in the URL; the server component refetches per page.
  const buildHref = (overrides: Record<string, string | undefined>) =>
    buildReviewQueueHref(
      { query, sort, facultyFilter, programFilter, statusFilter },
      overrides,
    );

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

  const programOptions = scope?.programNames ?? [];

  return (
    <div>
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            {header}

            {facultyFilter ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                <span className="text-foreground">
                  Showing syllabi for{" "}
                  <span className="font-medium">{facultyFilter}</span>
                </span>
                <Link
                  href={REVIEW_QUEUE_BASE_PATH}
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

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Sort by submission date"
                    onClick={() =>
                      pushHref({ sort: sort === "desc" ? "asc" : undefined })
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
                onClick={() => router.push(detailHref(row.original.id))}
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
