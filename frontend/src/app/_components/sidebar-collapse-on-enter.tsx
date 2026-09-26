"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { useSidebar } from "@/shared/components/ui/sidebar";

/**
 * Collapses the nav sidebar to its icon rail whenever this detail view is
 * entered. SidebarProvider seeds its open state only from `defaultOpen` and
 * never reads it back, so a client-side navigation that keeps the provider
 * mounted (clicking a syllabus from the expanded list) would otherwise leave
 * the nav expanded beside the document/comments panel.
 *
 * Collapses once per pathname (on mount and on each navigation), keyed off
 * `usePathname()` which ignores search params, so a manual expand persists
 * across `?mode` / `?section` toggles and only resets on the next navigation.
 * `setOpen` is deliberately not an effect dependency: in SidebarProvider it is
 * a `useCallback` keyed on `open`, so its identity flips on every toggle, and
 * depending on it would snap a manual expand straight back to collapsed. The
 * latest-ref keeps the closure correct without re-triggering the effect.
 */
export function SidebarCollapseOnEnter() {
  const { setOpen } = useSidebar();
  const pathname = usePathname();
  const setOpenRef = useRef(setOpen);
  const collapsedPath = useRef<string | null>(null);

  useEffect(() => {
    setOpenRef.current = setOpen;
  }, [setOpen]);

  useEffect(() => {
    if (collapsedPath.current === pathname) return;
    collapsedPath.current = pathname;
    setOpenRef.current(false);
  }, [pathname]);

  return null;
}
