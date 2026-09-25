import type { Metadata } from "next";

import { syllabusStatusTitle } from "@/modules/syllabus/components/detail/syllabus-status-title";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

/**
 * Title metadata for every role's syllabus detail route. Routes pass the
 * un-awaited `params` promise so the page shell stays non-blocking, and supply
 * their own role label (omitted where the title is status-only) and
 * description.
 */
export async function syllabusDetailMetadata(
  params: Promise<{ id: string }>,
  { roleLabel, description }: { roleLabel?: string; description: string },
): Promise<Metadata> {
  const { id } = await params;
  const syllabi = await getSyllabus({ id });
  const status = syllabusStatusTitle(syllabi.status);
  return {
    title: roleLabel ? `${status} | ${roleLabel}` : status,
    description,
  };
}
