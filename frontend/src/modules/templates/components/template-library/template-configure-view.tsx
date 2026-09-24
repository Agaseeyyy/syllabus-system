import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Role } from "@/shared/constants/roles";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { getTemplateById } from "../../data/get-template";
import { getTemplateConfiguration } from "../../data/get-template-configuration";
import { TemplateStructureWorkspace } from "./template-structure-workspace";

type ConfigureParams = Promise<{ id: string }>;
type ConfigureSearchParams = Promise<{ section?: string }>;

function ConfigureLoading() {
  return (
    <PhantomSkeleton style={{ height: "100svh", width: "100%" }}>
      <div className="h-svh w-full" />
    </PhantomSkeleton>
  );
}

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
  const session = await requireUser(allowedRoles);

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
// behind this boundary instead of blocking the route's static shell.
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
    <Suspense fallback={<ConfigureLoading />}>
      <TemplateConfigureRoute
        params={params}
        searchParams={searchParams}
        allowedRoles={allowedRoles}
        backHref={backHref}
      />
    </Suspense>
  );
}
