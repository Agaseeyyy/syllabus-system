import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/shared/lib/auth/role";
import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getTemplates } from "@/modules/templates/data/get-templates";

export const metadata: Metadata = {
  title: "Template Library",
  description: "Browse and pick a syllabus template to use.",
};

export default async function Page() {
  const session = await requireUser();
  if (!isRoleGuardDisabled() && session.user.role !== ROLES.INSTRUCTOR) {
    redirect(redirectByRole(session.user.role));
  }

  const result = await getTemplates();
  const templateData = result.ok ? result.data.templates : [];

  if (!result.ok) {
    console.error("Failed to load templates:", result.error);
  }

  return (
    <AppPageShell>
      <TemplateDataTable
        data={templateData}
        mode="use"
        useHref="/instructors/syllabi-list/create-syllabus?templateId={id}"
      />
    </AppPageShell>
  );
}
