import type { Metadata } from "next";
import { getTemplates } from "./action";
import { TemplateDataTable } from "./components/TemplateDataTable";
import { AppPageShell } from "@/components/app-page-shell";
import { Template } from "./type";

export const metadata: Metadata = {
  title: "Template Library",
  description: "View and manage your template library",
};

export const dynamic = "force-dynamic";

export default async function Page() {
  const response = await getTemplates();
  const templateData: Template[] = response?.templates || [];

  return (
    <AppPageShell>
      <TemplateDataTable data={templateData} />
    </AppPageShell>
  );
}
