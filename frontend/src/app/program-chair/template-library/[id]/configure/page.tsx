import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { getTemplateById } from "@/modules/templates/data/get-template";
import { getTemplateConfiguration } from "@/modules/templates/data/get-template-configuration";
import { TemplateStructureWorkspace } from "@/modules/templates/components/template-library/template-structure-workspace";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Configure Template Structure | SAM",
  description: "Configure template structure, locked institutional fields, and editable sections.",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const session = await requireUser();
  if (
    !isRoleGuardDisabled() &&
    session.user.role !== ROLES.PC &&
    session.user.role !== ROLES.ADMIN
  ) {
    redirect(redirectByRole(session.user.role));
  }

  const { id } = await params;
  const { section } = await searchParams;

  const [templateResult, configuration] = await Promise.all([
    getTemplateById(id),
    getTemplateConfiguration(id),
  ]);

  if (!templateResult.ok || !templateResult.data.template) {
    notFound();
  }

  return (
    <TemplateStructureWorkspace
      template={templateResult.data.template}
      initialConfiguration={configuration?.success ? configuration : null}
      initialSectionId={section}
      backHref="/program-chair/template-library"
    />
  );
}
