"use client";

import { useEffect, useState } from "react";

/**
 * Client hook for URL-driven queue search: owns the input draft and pushes the
 * q param once typing settles. Callers reset to page 1 by dropping the page
 * param in their pushHref.
 */
export function useDebouncedSearch(
  query: string,
  pushHref: (overrides: Record<string, string | undefined>) => void,
) {
  const [queryDraft, setQueryDraft] = useState(query);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (queryDraft.trim() !== query) {
        pushHref({ q: queryDraft.trim() || undefined });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryDraft]);

  return [queryDraft, setQueryDraft] as const;
}
