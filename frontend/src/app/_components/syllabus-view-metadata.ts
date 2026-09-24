import type { Metadata } from "next";

import { syllabusStatusTitle } from "@/modules/syllabus/components/detail/syllabus-status-title";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

/**
 * Metadata for the read-only syllabus-view routes (admin and dean-staff). Their
 * pages are identical apart from the role shown in the title, so the title and
 * the syllabus fetch live here once; each route passes its own `roleLabel`.
 */
export async function syllabusViewMetadata(
  id: string,
  roleLabel: string,
): Promise<Metadata> {
  const syllabi = await getSyllabus({ id });
  return {
    title: `${syllabusStatusTitle(syllabi.status)} | ${roleLabel}`,
    description: "View a syllabus record.",
  };
}
