import type { Metadata } from "next";

import {
  SyllabusDetailPage,
  syllabusStatusTitle,
} from "@/modules/syllabus/components/detail/syllabus-detail-page";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const syllabi = await getSyllabus({ id });
  return {
    title: `${syllabusStatusTitle(syllabi.status)} | Dean Staff`,
    description: "View a syllabus record.",
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <SyllabusDetailPage id={id} canEdit={false} />;
}
