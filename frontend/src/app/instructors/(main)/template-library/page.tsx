import type { Metadata } from "next";
import { TemplateDataTable } from "@/modules/templates/components/template-library/TemplateDataTable";
import { AppPageShell } from "@/shared/components/app-page-shell";
import { getTemplates } from "@/modules/templates/data/get-templates";
import type { Template } from "@/modules/templates/types";

export const metadata: Metadata = {
  title: "Template Library",
  description: "View and manage your template library",
};

export default async function Page() {
  const response = await getTemplates();
  const templateData: Template[] = response?.templates || [];

  return (
    <AppPageShell>
      <TemplateDataTable data={templateData} />
    </AppPageShell>
  );
}
