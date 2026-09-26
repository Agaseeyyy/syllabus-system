import { Suspense } from "react";
import { notFound } from "next/navigation";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Role } from "@/shared/constants/roles";
import { getTemplateById } from "../../data/get-template";
import { getTemplateConfiguration } from "../../data/get-template-configuration";
import { TemplateStructureWorkspace } from "./template-structure-workspace";
import { TemplateConfigureLoading } from "./template-configure-loading";

type ConfigureParams = Promise<{ id: string }>;
type ConfigureSearchParams = Promise<{ section?: string }>;

async function TemplateConfigureRoute({
  params,
  searchParams,
  allowedRoles,
  backHref,
}: {
  params: ConfigureParams;
  searchParams: ConfigureSearchParams;
  allowedRoles: Role[];
  backHref: string;
}) {
  await requireUser(allowedRoles);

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
      backHref={backHref}
    />
  );
}

// The role check and the template reads are request data, so the workspace streams
// behind this boundary instead of blocking the route's static shell. The fallback
// mounts the real header/sidebar/panel chrome with mock data so phantom-ui derives
// the skeleton from the actual component DOM instead of hand-maintained geometry.
export function TemplateConfigureView({
  params,
  searchParams,
  allowedRoles,
  backHref,
}: {
  params: ConfigureParams;
  searchParams: ConfigureSearchParams;
  allowedRoles: Role[];
  backHref: string;
}) {
  return (
    <Suspense fallback={<TemplateConfigureLoading backHref={backHref} />}>
      <TemplateConfigureRoute
        params={params}
        searchParams={searchParams}
        allowedRoles={allowedRoles}
        backHref={backHref}
      />
    </Suspense>
  );
}
