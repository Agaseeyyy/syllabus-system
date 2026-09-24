import type { Metadata } from "next";

import { TemplateLibraryView } from "@/modules/templates/components/template-library/template-library-view";

export const metadata: Metadata = {
  title: "Template Library | Dean Staff",
  description: "Manage and use template libraries for syllabus formatting.",
};

export default function TemplateLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  return <TemplateLibraryView searchParams={searchParams} />;
}
