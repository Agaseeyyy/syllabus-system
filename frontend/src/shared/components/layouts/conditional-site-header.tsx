"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";

const WORKSPACE_PREFIXES = ["/program-chair/review-queue/"];

export function ConditionalSiteHeader() {
  const pathname = usePathname();
  const isWorkspace = WORKSPACE_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  if (isWorkspace) return null;
  return <SiteHeader />;
}