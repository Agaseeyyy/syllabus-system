import type { Metadata } from "next";
import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getInstructorCoursesForCreation } from "@/modules/courses/data/get-instructor-courses-for-creation";
import { getTemplates } from "@/modules/templates/data/get-templates";

export const metadata: Metadata = {
  title: "Create Syllabus | Instructor",
  description: "Create a new syllabus using templates uploaded",
};

export default async function CreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ curriculumId?: string; templateId?: string }>;
}) {
  const { curriculumId, templateId } = await searchParams;

  const templatesResult = await getTemplates();
  const templates = templatesResult.ok ? templatesResult.data.templates : [];

  if (!templatesResult.ok) {
    console.error(
      "Failed to load templates for create-syllabus page:",
      templatesResult.error,
    );
  }

  const coursesResult = await getInstructorCoursesForCreation();
  const courses: Course[] = coursesResult.ok ? coursesResult.data : [];

  if (!coursesResult.ok) {
    console.error(
      "Failed to load instructor courses for create-syllabus page:",
      coursesResult.error,
    );
  }

  return (
    <CreateSyllabusWizard
      courses={courses}
      templates={templates}
      curriculumId={curriculumId}
      templateId={templateId}
    />
  );
}
