import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { TemplateDataTable } from "@/modules/templates/components/template-library/template-data-table";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getTemplateConfiguration } from "@/modules/templates/data/get-template-configuration";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Template Library | Program Chair",
  description: "Manage and use template libraries for syllabus formatting.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const session = await requireUser();
  if (!isRoleGuardDisabled() && session.user.role !== ROLES.PC) {
    redirect(redirectByRole(session.user.role));
  }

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
        mode="manage"
        useHref="/program-chair/syllabi-list/create-syllabus?templateId={id}"
        selectedTemplateId={templateId}
        initialConfiguration={configuration?.success ? configuration : null}
      />
    </AppPageShell>
  );
}
