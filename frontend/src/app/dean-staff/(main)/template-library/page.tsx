import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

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
