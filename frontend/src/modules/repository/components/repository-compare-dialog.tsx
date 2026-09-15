"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { GitCompareIcon, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";
import { fetchRepositoryItemsAction } from "@/modules/repository/actions/fetch-repository-items.action";

export type CompareCandidate = {
  id: string;
  courseCode?: string;
  title?: string;
  academicYear?: string;
  semester?: string;
};

type RepositoryCompareDialogProps = {
  basePrefix: string;
  currentId: string;
  currentCourseCode?: string;
  candidates?: CompareCandidate[];
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function RepositoryCompareDialog({
  basePrefix,
  currentId,
  currentCourseCode,
  candidates: initialCandidates = [],
  trigger,
  open,
  onOpenChange,
}: RepositoryCompareDialogProps) {
  const router = useRouter();
  const loader = useTopLoader();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [items, setItems] = useState<CompareCandidate[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPending, startTransition] = useTransition();

  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);

  // Load initial candidates or search on query change
  const fetchCandidates = useCallback(
    async (query: string, pageNum = 1, append = false) => {
      const result = await fetchRepositoryItemsAction({
        page: pageNum,
        limit: 12,
        search: query.trim(),
        excludeId: currentId,
      });

      if (result.ok) {
        setItems((prev) =>
          append ? [...prev, ...result.data.items] : result.data.items,
        );
        setPage(result.data.page);
        setTotal(result.data.total);
        setHasMore(result.data.hasMore);
      }
    },
    [currentId],
  );

  // Trigger initial fetch when dialog opens
  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setSearch("");
      return;
    }

    startTransition(async () => {
      await fetchCandidates("");
    });
  }, [open, fetchCandidates]);

  // Debounced search when dialog is open
  useEffect(() => {
    if (!open) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        await fetchCandidates(search, 1, false);
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [search, open, fetchCandidates]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore || isPending) return;

    setIsLoadingMore(true);
    try {
      await fetchCandidates(search, page + 1, true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, isPending, fetchCandidates, search, page]);

  function handleCompare() {
    if (!selectedId) return;

    loader.start();
    router.push(`${basePrefix}/${currentId}/?compare=${selectedId}`);
  }

  // Fallback to initialCandidates if server fetch returns empty initially
  const displayItems =
    items.length > 0
      ? items
      : search.trim() === "" && initialCandidates.length > 0
        ? initialCandidates.filter((i) => i.id !== currentId)
        : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setSelectedId(null);
          setSearch("");
        }
        onOpenChange?.(nextOpen);
      }}
    >
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-w-2xl!">
        <DialogHeader>
          <DialogTitle>Compare syllabus</DialogTitle>
          <DialogDescription>
            Search and select another archived syllabus record to compare side by side.
          </DialogDescription>
        </DialogHeader>

        <div className="pt-1">
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>
                <Search className="size-4 text-muted-foreground" />
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setSearch(e.target.value)
              }
              placeholder="Search by course code, title, or academic year..."
              className="h-9 text-xs"
            />
          </InputGroup>
        </div>

        {isPending && displayItems.length === 0 ? (
          <div className="grid h-[55vh] gap-3 sm:grid-cols-2 p-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-lg border border-border/50 bg-muted/20 animate-pulse"
              />
            ))}
          </div>
        ) : displayItems.length > 0 ? (
          <ScrollArea className="h-[55vh] pr-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {displayItems.map((item) => {
                const selected = selectedId === item.id;
                const isSameCourse =
                  currentCourseCode && item.courseCode === currentCourseCode;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "group rounded-lg border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/50 relative",
                      selected &&
                        "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <GitCompareIcon className="size-3.5 text-muted-foreground" />
                        {item.courseCode ?? "Syllabus"}
                      </div>
                      {isSameCourse && (
                        <span className="text-[10px] bg-primary/10 text-primary font-medium px-1.5 py-0.5 rounded">
                          Same Course
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {item.title ?? "Untitled syllabus"}
                    </p>
                    <p className="mt-2.5 text-[11px] text-muted-foreground/80">
                      {item.academicYear ?? "No academic year"} ·{" "}
                      {item.semester ?? "No semester"}
                    </p>
                  </button>
                );
              })}
            </div>

            <div ref={scrollSentinelRef} className="h-2 w-full" />

            {hasMore ? (
              <div className="flex justify-center py-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadMore()}
                  disabled={isLoadingMore}
                  className="text-xs gap-1.5"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Loading more...
                    </>
                  ) : (
                    `Show More (${displayItems.length} of ${total})`
                  )}
                </Button>
              </div>
            ) : null}
          </ScrollArea>
        ) : (
          <Empty className="border border-dashed border-border py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GitCompareIcon className="size-4" />
              </EmptyMedia>
              <EmptyTitle>No comparable records found</EmptyTitle>
              <EmptyDescription>
                {search.trim()
                  ? "No archived syllabi matched your search query."
                  : "Add another archived syllabus record before comparing this PDF."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        <DialogFooter>
          {!selectedId ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button type="button" disabled className="opacity-60">
                    Continue
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6}>
                Select a syllabus record to compare
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button type="button" onClick={handleCompare}>
              Continue
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
