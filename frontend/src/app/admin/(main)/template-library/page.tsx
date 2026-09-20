import type { Metadata } from "next";

import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getTemplateConfiguration } from "@/modules/templates/data/get-template-configuration";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

export const metadata: Metadata = {
  title: "Template Library | Admin",
  description: "Manage and use template libraries for syllabus formatting.",
};

export default async function AdminTemplateLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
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
        selectedTemplateId={templateId}
        initialConfiguration={configuration?.success ? configuration : null}
      />
    </AppPageShell>
  );
}
