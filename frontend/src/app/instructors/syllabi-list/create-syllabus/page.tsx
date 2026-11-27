import type { Metadata } from "next";

import { CreateSyllabusContent } from "@/app/_components/create-syllabus-content";

export const metadata: Metadata = {
  title: "Create Syllabus | Instructor",
  description: "Create a new syllabus using templates uploaded",
};

export default async function CreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{
    courseId?: string;
    programId?: string;
    templateId?: string;
    importedDraftId?: string;
  }>;
}) {
  const { courseId, programId, templateId, importedDraftId } = await searchParams;

  return <CreateSyllabusContent courseId={courseId} programId={programId} templateId={templateId} importedDraftId={importedDraftId} />;
}
