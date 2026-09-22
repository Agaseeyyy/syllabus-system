import type { Metadata } from "next";

import {
  SyllabusDetailPage,
  syllabusStatusTitle,
} from "@/modules/syllabus/components/detail/syllabus-detail-page";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const syllabi = await getSyllabus({ id });
  return {
    title: `${syllabusStatusTitle(syllabi.status)} | Program Chair`,
    description: "View and manage the syllabus you are preparing.",
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; section?: string }>;
}) {
  const { id } = await params;
  const { mode, section } = await searchParams;

  return <SyllabusDetailPage id={id} mode={mode} section={section} />;
}
