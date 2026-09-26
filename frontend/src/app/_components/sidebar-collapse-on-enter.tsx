"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { useSidebar } from "@/shared/components/ui/sidebar";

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
