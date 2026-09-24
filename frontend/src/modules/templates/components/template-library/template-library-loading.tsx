import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { TemplateDataTable, type TemplateDataTableProps } from "./template-data-table";
import type { Template } from "../../types/template";

// Literals rather than new Date(): a module-scope clock read fails the build under Cache Components.
const placeholderTemplates: Template[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  name: "Template Name",
  description: "Template description",
  status: "Active",
  path: `/templates/template-${i}.docx`,
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
  modifiedBy: "Jane Doe",
  programOutcomes: [],
}));

// Streaming skeleton shared by every role's (main)/template-library/loading.tsx.
// Props mirror the page's TemplateDataTable mode/useHref so the shell matches the real table.
export function TemplateLibraryLoading({
  mode,
  useHref,
}: Pick<TemplateDataTableProps, "mode" | "useHref">) {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <TemplateDataTable data={placeholderTemplates} mode={mode} useHref={useHref} />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
