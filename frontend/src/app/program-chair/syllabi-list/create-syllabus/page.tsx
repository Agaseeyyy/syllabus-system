import type { Metadata } from "next";

import { CreateSyllabusContent } from "@/app/_components/create-syllabus-content";

export const metadata: Metadata = {
  title: "Create Syllabus | Program Chair",
  description: "Create a new syllabus from templates or from scratch.",
};

export default async function CreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ curriculumId?: string; templateId?: string; importedDraftId?: string }>;
}) {
  const { curriculumId, templateId, importedDraftId } = await searchParams;

  return <CreateSyllabusContent curriculumId={curriculumId} templateId={templateId} importedDraftId={importedDraftId} />;
}
