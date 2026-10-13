"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { RepositoryFilters } from "./repository-filters";
import { RepositoryCard } from "./repository-card";
import { RepositoryGridEmpty } from "./repository-grid-empty";
import { RepositoryGridSort } from "./repository-grid-sort";
import { Button } from "@/shared/components/ui/button";
import type {
  PaginatedRepositoryItemsResult,
  RepositoryItem,
} from "@/modules/repository/types/repository";
import { fetchRepositoryItemsAction } from "@/modules/repository/actions/fetch-repository-items.action";

type Props = {
  initialPagination?: PaginatedRepositoryItemsResult;
  items?: RepositoryItem[];
  academicYears: string[];
  programs: string[];
  instructors: string[];
  canDelete: boolean;
};

export function RepositoryGrid({
  initialPagination,
  items: fallbackItems = [],
  academicYears,
  programs,
  instructors,
  canDelete,
}: Props) {
  const initialItems = initialPagination?.items ?? fallbackItems;
  const initialTotal = initialPagination?.total ?? initialItems.length;
  const initialHasMore = initialPagination?.hasMore ?? false;
  const initialPage = initialPagination?.page ?? 1;

  const [items, setItems] = useState<RepositoryItem[]>(initialItems);
  const [page, setPage] = useState(initialPage);
  const [total, setTotal] = useState(initialTotal);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [academicYear, setAcademicYear] = useState("All Years");
  const [program, setProgram] = useState("All Programs");
  const [instructor, setInstructor] = useState("All Instructors");
  const [sortBy, setSortBy] = useState<"newest" | "oldest">("newest");

  const isFirstMount = useRef(true);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Sync state when initialPagination changes (e.g. after server revalidation / router.refresh)
  useEffect(() => {
    if (initialPagination) {
      setItems(initialPagination.items);
      setTotal(initialPagination.total);
      setHasMore(initialPagination.hasMore);
      setPage(initialPagination.page);
    }
  }, [initialPagination]);

  const handleItemDeleted = useCallback((deletedId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== deletedId));
    setTotal((prev) => Math.max(0, prev - 1));
  }, []);

  // Fetch updated list from server on filter/search change
  const applyFilters = useCallback(
    async (
      searchQuery: string,
      year: string,
      prog: string,
      inst: string,
      sort: "newest" | "oldest",
    ) => {
      startTransition(async () => {
        const result = await fetchRepositoryItemsAction({
          page: 1,
          limit: 12,
          search: searchQuery,
          academicYear: year,
          program: prog,
          instructor: inst,
          sortBy: sort,
        });

        if (result.ok) {
          setItems(result.data.items);
          setPage(result.data.page);
          setTotal(result.data.total);
          setHasMore(result.data.hasMore);
        }
      });
    },
    [],
  );

  // Debounced search / filter watcher
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    const timer = setTimeout(() => {
      void applyFilters(search, academicYear, program, instructor, sortBy);
    }, 250);

    return () => clearTimeout(timer);
  }, [search, academicYear, program, instructor, sortBy, applyFilters]);

  // Load next page
  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore || isPending) return;

    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const result = await fetchRepositoryItemsAction({
        page: nextPage,
        limit: 12,
        search,
        academicYear,
        program,
        instructor,
        sortBy,
      });

      if (result.ok) {
        setItems((prev) => [...prev, ...result.data.items]);
        setPage(result.data.page);
        setTotal(result.data.total);
        setHasMore(result.data.hasMore);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    isLoadingMore,
    hasMore,
    isPending,
    page,
    search,
    academicYear,
    program,
    instructor,
    sortBy,
  ]);

  // Infinite scroll trigger via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "250px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  return (
    <div className="flex flex-col flex-1">
      <RepositoryFilters
        search={search}
        onSearchChange={setSearch}
        academicYear={academicYear}
        onAcademicYearChange={setAcademicYear}
        program={program}
        onProgramChange={setProgram}
        instructor={instructor}
        onInstructorChange={setInstructor}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />

      <RepositoryGridSort
        count={total}
        sortBy={sortBy}
        onSortToggle={() => setSortBy(sortBy === "newest" ? "oldest" : "newest")}
      />

      <div className="pb-6">
        {isPending && items.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 py-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-44 rounded-lg border border-border/50 bg-muted/20 animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <RepositoryGridEmpty />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {items.map((item) => (
                <RepositoryCard
                  key={item.id}
                  item={item}
                  candidates={items}
                  canDelete={canDelete}
                  onDeleted={handleItemDeleted}
                />
              ))}
            </div>

            {/* Sentinel for infinite scroll */}
            <div ref={sentinelRef} className="h-4 w-full" />

            {/* Show more button / loading indicator */}
            {hasMore ? (
              <div className="flex flex-col items-center justify-center gap-2 py-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadMore()}
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Loading more syllabi...
                    </>
                  ) : (
                    `Show More (${items.length} of ${total})`
                  )}
                </Button>
                <span className="text-xs text-muted-foreground">
                  Scroll down or click to load more
                </span>
              </div>
            ) : items.length > 0 && total > 12 ? (
              <p className="text-center text-xs text-muted-foreground py-4">
                Showing all {total} repository syllabi
              </p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
