"use client";

import { useEffect, useRef } from "react";

/**
 * Warns the user before leaving the workspace while staged review comments
 * have not been sent yet (beforeunload + link-click intercept).
 *
 * Callers must invoke `markNavigating()` before programmatically navigating
 * after a successful submit so the guard does not block their own redirect.
 */
export function useStagedCommentGuard(hasStagedComments: boolean) {
  const navigatingRef = useRef(false);

  useEffect(() => {
    if (!hasStagedComments) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasStagedComments]);

  useEffect(() => {
    if (!hasStagedComments) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      const target = (e.target as HTMLElement).closest("a[href]");
      if (target && !navigatingRef.current) {
        if (
          !window.confirm(
            "You have staged comments that haven't been sent. Leave anyway?",
          )
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, [hasStagedComments]);

  return {
    markNavigating: () => {
      navigatingRef.current = true;
    },
  };
}
