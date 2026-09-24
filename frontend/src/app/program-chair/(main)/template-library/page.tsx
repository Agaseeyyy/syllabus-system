import type { Metadata } from "next";

import { TemplateLibraryView } from "@/modules/templates/components/template-library/template-library-view";

export const metadata: Metadata = {
  title: "Template Library | Program Chair",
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
      mode="manage"
      useHref="/program-chair/syllabi-list/create-syllabus?templateId={id}"
    />
  );
}
