"use client";

import { usePathname } from "next/navigation";

import { syllabusDetailBase } from "@/shared/utils/role";

/** The syllabus list route for the role tree this page is rendered in. */
export function useSyllabusDetailBase(): string {
  return syllabusDetailBase(usePathname());
}

/**
 * Builds a syllabus detail URL that stays inside the caller's own role tree, so
 * a Program Chair opening a record from their list never lands on an instructor
 * route. Pass `edit` for the wizard's `?mode=edit` entry point.
 */
export function useSyllabusDetailHref() {
  const base = useSyllabusDetailBase();

  return (id: string, { edit = false }: { edit?: boolean } = {}) =>
    `${base}/${id}${edit ? "?mode=edit" : ""}`;
}
