import { SyllabusDetailPage } from "@/app/_components/syllabus-detail-page";
import { syllabusDetailMetadata } from "@/app/_components/syllabus-detail-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return syllabusDetailMetadata(params, {
    roleLabel: "Dean Staff",
    description: "View a syllabus record.",
  });
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <SyllabusDetailPage id={id} canEdit={false} />;
}
