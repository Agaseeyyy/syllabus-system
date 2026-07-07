import type { Metadata } from "next";
import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getTemplates } from "@/modules/templates/data/get-templates";

export const metadata: Metadata = {
  title: "Template Library",
  description: "View and manage your template library",
};

export default async function Page() {
  const result = await getTemplates();
  const templateData = result.ok ? result.data.templates : [];

  if (!result.ok) {
    console.error("Failed to load templates:", result.error);
  }

  return (
    <AppPageShell>
      <TemplateDataTable data={templateData} />
    </AppPageShell>
  );
}
