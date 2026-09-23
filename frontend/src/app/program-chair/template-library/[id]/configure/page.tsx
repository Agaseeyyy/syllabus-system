import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { getTemplateById } from "@/modules/templates/data/get-template";
import { getTemplateConfiguration } from "@/modules/templates/data/get-template-configuration";
import { TemplateStructureWorkspace } from "@/modules/templates/components/template-library/template-structure-workspace";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export const metadata: Metadata = {
  title: "Configure Template Structure | SAM",
  description: "Configure template structure, locked institutional fields, and editable sections.",
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
};

function ConfigureLoading() {
  return (
    <PhantomSkeleton style={{ height: "100svh", width: "100%" }}>
      <div className="h-svh w-full" />
    </PhantomSkeleton>
  );
}

async function TemplateConfigureRoute({ params, searchParams }: Props) {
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

// The role check and the template reads are request data, so the workspace streams
// behind this boundary instead of blocking the route's static shell.
export default function Page(props: Props) {
  return (
    <Suspense fallback={<ConfigureLoading />}>
      <TemplateConfigureRoute {...props} />
    </Suspense>
  );
}
