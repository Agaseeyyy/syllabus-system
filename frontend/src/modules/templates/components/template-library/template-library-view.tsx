import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { getTemplateConfiguration } from "@/modules/templates/data/get-template-configuration";
import { getTemplates } from "@/modules/templates/data/get-templates";
import type { TemplateDataTableProps } from "./template-data-table";
import { TemplateDataTable } from "./template-data-table";

type TemplateLibraryViewProps = {
  searchParams: Promise<{ template?: string }>;
  mode?: TemplateDataTableProps["mode"];
  useHref?: string;
};

// Presentation shared by every role's (main)/template-library route. The
// listing fetch and the table are identical across roles; only the column
// mode and the use-target href differ.
export async function TemplateLibraryView({
  searchParams,
  mode,
  useHref,
}: TemplateLibraryViewProps) {
  const { template: templateId } = await searchParams;

  const [result, configuration] = await Promise.all([
    getTemplates(),
    templateId ? getTemplateConfiguration(templateId) : Promise.resolve(null),
  ]);
  const templateData = result.ok ? result.data.templates : [];

  if (!result.ok) {
    console.error("Failed to load templates:", result.error);
  }

  return (
    <AppPageShell>
      <TemplateDataTable
        data={templateData}
        mode={mode}
        useHref={useHref}
        selectedTemplateId={templateId}
        initialConfiguration={configuration?.success ? configuration : null}
      />
    </AppPageShell>
  );
}
