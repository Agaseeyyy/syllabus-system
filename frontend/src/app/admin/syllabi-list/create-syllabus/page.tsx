import type { Metadata } from "next";

import { CreateSyllabusContent } from "@/app/_components/create-syllabus-content";

export const metadata: Metadata = {
  title: "Create Syllabus | Admin",
  description: "Create a new syllabus using templates uploaded",
};

export default async function AdminCreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ programId?: string; templateId?: string; importedDraftId?: string }>;
}) {
  const { programId, templateId, importedDraftId } = await searchParams;

  return <CreateSyllabusContent programId={programId} templateId={templateId} importedDraftId={importedDraftId} />;
}
