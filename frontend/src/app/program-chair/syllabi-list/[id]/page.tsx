import type { Metadata } from "next";

import { syllabusDetailMetadata } from "@/app/_components/syllabus-detail-metadata";
import { SyllabusDetailRoute } from "@/app/_components/syllabus-detail-page";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  return syllabusDetailMetadata(params, {
    roleLabel: "Program Chair",
    description: "View and manage the syllabus you are preparing.",
  });
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    mode?: string;
    section?: string;
    compare?: string;
    compareSource?: string;
  }>;
}) {
  return <SyllabusDetailRoute params={params} searchParams={searchParams} />;
}
