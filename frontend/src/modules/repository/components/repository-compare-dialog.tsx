"use client";

import type React from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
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
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { fetchRepositoryItemsAction } from "@/modules/repository/actions/fetch-repository-items.action";
import { CompareCandidateCard } from "./compare-candidate-card";

export type CompareSource = "current" | "repository";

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
  targetPath?: string;
  currentCourseCode?: string;
  currentCandidates?: CompareCandidate[];
  defaultSource?: CompareSource;
  candidates?: CompareCandidate[];
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function RepositoryCompareDialog({
  basePrefix,
  currentId,
  targetPath,
  currentCourseCode,
  currentCandidates,
  defaultSource = "repository",
  candidates: initialCandidates = [],
  trigger,
  open,
  onOpenChange,
}: RepositoryCompareDialogProps) {
  const router = useRouter();
  const loader = useTopLoader();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [source, setSource] = useState<CompareSource>(defaultSource);

  const [search, setSearch] = useState("");
  const [items, setItems] = useState<CompareCandidate[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPending, startTransition] = useTransition();

  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);

  const currentItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (currentCandidates ?? []).filter((item) => {
      if (item.id === currentId) return false;
      if (!query) return true;

      return [item.courseCode, item.title, item.academicYear, item.semester]
        .some((value) => value?.toLowerCase().includes(query));
    });
  }, [currentCandidates, currentId, search]);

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

    if (source !== "repository") return;

    startTransition(async () => {
      await fetchCandidates("");
    });
  }, [open, source, fetchCandidates]);

  // Debounced search when dialog is open
  useEffect(() => {
    if (!open || source !== "repository") return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        await fetchCandidates(search, 1, false);
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [search, open, source, fetchCandidates]);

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
    const path = targetPath ?? `${basePrefix}/${currentId}/`;
    const params = new URLSearchParams({ compare: selectedId });
    if (currentCandidates !== undefined) params.set("compareSource", source);
    router.push(`${path}?${params.toString()}`);
  }

  // Fallback to initialCandidates if server fetch returns empty initially
  const displayItems =
    source === "current"
      ? currentItems
      : items.length > 0
        ? items
        : search.trim() === "" && initialCandidates.length > 0
          ? initialCandidates.filter((i) => i.id !== currentId)
          : [];
  const emptyDescription = search.trim()
    ? source === "current"
      ? "No current syllabi matched your search query."
      : "No archived syllabi matched your search query."
    : source === "current"
      ? "There are no other current syllabi to compare."
      : "There are no archived syllabi available to compare.";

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
            {currentCandidates !== undefined
              ? "Choose a current syllabus or an archived repository syllabus to compare side by side."
              : "Search and select another archived syllabus record to compare side by side."}
          </DialogDescription>
        </DialogHeader>

        {currentCandidates !== undefined ? (
          <ToggleGroup
            type="single"
            value={source}
            variant="outline"
            size="sm"
            aria-label="Comparison source"
            onValueChange={(value) => {
              if (value !== "current" && value !== "repository") return;
              setSource(value);
              setSelectedId(null);
              setSearch("");
            }}
          >
            <ToggleGroupItem value="current">Current syllabi</ToggleGroupItem>
            <ToggleGroupItem value="repository">Repository</ToggleGroupItem>
          </ToggleGroup>
        ) : null}

        <div className="pt-1">
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>
                <Search className="size-4 text-muted-foreground" />
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              placeholder="Search by course code, title, or academic year..."
              className="h-9"
            />
          </InputGroup>
        </div>

        {source === "repository" && isPending && displayItems.length === 0 ? (
          <div className="grid h-compare-pane gap-3 sm:grid-cols-2 p-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-lg border border-border/50 bg-muted/20 animate-pulse"
              />
            ))}
          </div>
        ) : displayItems.length > 0 ? (
          <ScrollArea className="h-(--height-compare-pane)">
            <div className="pr-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {displayItems.map((item) => {
                const selected = selectedId === item.id;
                const isSameCourse = Boolean(
                  currentCourseCode && item.courseCode === currentCourseCode,
                );

                return (
                  <CompareCandidateCard
                    key={item.id}
                    item={item}
                    selected={selected}
                    isSameCourse={isSameCourse}
                    onSelect={() => setSelectedId(item.id)}
                  />
                );
              })}
            </div>

            <div ref={scrollSentinelRef} className="h-2 w-full" />

            {source === "repository" && hasMore ? (
              <div className="flex justify-center py-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadMore()}
                  disabled={isLoadingMore}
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
            </div>
          </ScrollArea>
        ) : (
          <div className="border border-dashed rounded-xl">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GitCompareIcon className="size-4" />
              </EmptyMedia>
              <EmptyTitle>No comparable records found</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
          </div>
        )}

        <DialogFooter>
          {!selectedId ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button type="button" disabled>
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
