"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";

const WORKSPACE_PREFIXES = ["/program-chair/review-queue/"];

// Pages that render their own h1. The header keeps the title text but stops
// being a heading, so the document keeps exactly one h1.
const PAGE_OWNED_HEADINGS = ["/program-chair/settings"];

export function ConditionalSiteHeader() {
  const pathname = usePathname();
  const isWorkspace = WORKSPACE_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  if (isWorkspace) return null;
  const pageOwnsHeading = PAGE_OWNED_HEADINGS.includes(pathname);
  return <SiteHeader titleAs={pageOwnsHeading ? "p" : "h1"} />;
}