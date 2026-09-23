import type { Metadata } from "next";

import { SyllabusDetailPage } from "@/app/_components/syllabus-detail-page";
import { syllabusStatusTitle } from "@/modules/syllabus/components/detail/syllabus-status-title";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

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
