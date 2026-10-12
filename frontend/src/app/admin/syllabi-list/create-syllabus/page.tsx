import type { Metadata } from "next";

import { CreateSyllabusContent } from "@/app/_components/create-syllabus-content";

export const metadata: Metadata = {
  title: "Create Syllabus | Admin",
  description: "Create a new syllabus using templates uploaded",
};

export default async function AdminCreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ curriculumId?: string; templateId?: string; importedDraftId?: string }>;
}) {
  const { curriculumId, templateId, importedDraftId } = await searchParams;

  return <CreateSyllabusContent curriculumId={curriculumId} templateId={templateId} importedDraftId={importedDraftId} />;
}
