import type { Metadata } from "next";

import type { Role } from "@/shared/constants/roles";
import { TemplateConfigureView } from "@/modules/templates/components/template-library/template-configure-view";

export type TemplateConfigureRouteProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
};

/** Title metadata for every role's template-configure route; only the role suffix differs. */
export function templateConfigureMetadata(titleSuffix: string): Metadata {
  return {
    title: `Configure Template Structure | ${titleSuffix}`,
    description:
      "Configure template structure, locked institutional fields, and editable sections.",
  };
}

/**
 * Route adapter for the role-variant template-configure trees: passes the
 * un-awaited segment promises into the shared view so the page shell stays
 * non-blocking.
 */
export function TemplateConfigurePage({
  params,
  searchParams,
  allowedRoles,
  backHref,
}: TemplateConfigureRouteProps & {
  allowedRoles: Role[];
  backHref: string;
}) {
  return (
    <TemplateConfigureView
      params={params}
      searchParams={searchParams}
      allowedRoles={allowedRoles}
      backHref={backHref}
    />
  );
}
