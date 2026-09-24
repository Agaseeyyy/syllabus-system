import type { Metadata } from "next";

import { TemplateLibraryView } from "@/modules/templates/components/template-library/template-library-view";

export const metadata: Metadata = {
  title: "Template Library | Instructor",
  description: "Manage and use template libraries for syllabus formatting.",
};

export default function TemplateLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  return (
    <TemplateLibraryView
      searchParams={searchParams}
      mode="use"
      useHref="/instructors/syllabi-list/create-syllabus?templateId={id}"
    />
  );
}
