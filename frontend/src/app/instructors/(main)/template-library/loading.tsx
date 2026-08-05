import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import type { Template } from "@/modules/templates/types/template";

const placeholderTemplates: Template[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  name: "Template Name",
  description: "Template description",
  status: "Active",
  path: `/templates/template-${i}.docx`,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  modifiedBy: "Jane Doe",
  programOutcomes: [],
}));

export default function TemplateLibraryLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <TemplateDataTable data={placeholderTemplates} mode="use" useHref="/instructors/syllabi-list/create-syllabus?templateId={id}" />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
