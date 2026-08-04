import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/shared/lib/auth/role";
import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

export const metadata: Metadata = {
  title: "Template Library",
  description: "Upload, configure, and manage syllabus templates.",
};

export default async function Page() {
  const session = await requireUser();
  if (!isRoleGuardDisabled() && session.user.role !== ROLES.STAFF) {
    redirect(redirectByRole(session.user.role));
  }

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
