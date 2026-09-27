"use client";

import { useCallback, useEffect, useState, useTransition } from "react";

import { fetchRepositoryItemsAction } from "@/modules/repository/actions/fetch-repository-items.action";
import type { RepositoryItem } from "@/modules/repository/types/repository";

const DEFAULT_LIMIT = 12;

export type UseRepositoryItemsResult = {
  items: RepositoryItem[];
  total: number;
  page: number;
  hasMore: boolean;
  isLoadingMore: boolean;
  isSearching: boolean;
  isEmpty: boolean;
  search: string;
  setSearch: (value: string) => void;
  loadMore: () => void;
};

/**
 * Server-driven, paginated list of repository syllabi with debounced search.
 * Shared by the repository page grid and the revise-from-repository dialog so
 * neither keeps its own copy of the fetch/pagination/search-reset logic.
 */
export function useRepositoryItems({
  enabled = true,
  limit = DEFAULT_LIMIT,
}: {
  enabled?: boolean;
  limit?: number;
} = {}): UseRepositoryItemsResult {
  const [items, setItems] = useState<RepositoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [search, setSearch] = useState("");
  const [isSearching, startSearchTransition] = useTransition();

  const fetchPage = useCallback(
    async (targetPage: number, query: string, append: boolean) => {
      const result = await fetchRepositoryItemsAction({
        page: targetPage,
        limit,
        search: query,
      });
      if (!result.ok) return;

      const { items: nextItems, page: nextPage, total: nextTotal, hasMore: nextHasMore } =
        result.data;
      setItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
      setPage(nextPage);
      setTotal(nextTotal);
      setHasMore(nextHasMore);
    },
    [limit],
  );

  // Reset to page 1 whenever the dialog opens or the search term settles.
  // Items and `loaded` persist across a disabled period; the reopen fetch
  // refreshes them, so there is nothing to synchronously reset on close.
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const timer = setTimeout(() => {
      startSearchTransition(() => {
        void fetchPage(1, search, false).then(() => setLoaded(true));
      });
    }, search ? 250 : 0);

    return () => clearTimeout(timer);
  }, [enabled, search, fetchPage]);

  const loadMore = useCallback(() => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    void fetchPage(page + 1, search, true).finally(() => setIsLoadingMore(false));
  }, [isLoadingMore, hasMore, page, search, fetchPage]);

  return {
    items,
    total,
    page,
    hasMore,
    isLoadingMore,
    isSearching,
    isEmpty: loaded && items.length === 0,
    search,
    setSearch,
    loadMore,
  };
}
