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
    curriculumId?: string;
    templateId?: string;
    importedDraftId?: string;
  }>;
}) {
  const { courseId, curriculumId, templateId, importedDraftId } = await searchParams;

  return <CreateSyllabusContent courseId={courseId} curriculumId={curriculumId} templateId={templateId} importedDraftId={importedDraftId} />;
}
