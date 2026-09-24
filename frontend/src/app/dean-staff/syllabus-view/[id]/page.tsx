import { SyllabusDetailPage } from "@/app/_components/syllabus-detail-page";
import { syllabusViewMetadata } from "@/app/_components/syllabus-view-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return syllabusViewMetadata(id, "Dean Staff");
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <SyllabusDetailPage id={id} canEdit={false} />;
}
