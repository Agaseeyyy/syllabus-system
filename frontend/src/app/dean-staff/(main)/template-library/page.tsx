import { getTemplates } from "./action";
import { TemplateDataTable } from "./components/TemplateDataTable";
import { AppPageShell } from "@/components/app-page-shell";
import { Template } from "./type";

export default async function Page() {
  const response = await getTemplates();
  const templateData: Template[] = response?.templates || [];

  return (
    <AppPageShell>
      <TemplateDataTable data={templateData} />
    </AppPageShell>
  );
}
