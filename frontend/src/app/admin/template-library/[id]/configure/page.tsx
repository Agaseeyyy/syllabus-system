import type { Metadata } from "next";

import { ROLES } from "@/shared/constants/roles";
import { TemplateConfigureView } from "@/modules/templates/components/template-library/template-configure-view";

export const metadata: Metadata = {
  title: "Configure Template Structure | Admin",
  description:
    "Configure template structure, locked institutional fields, and editable sections.",
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
};

export default function AdminTemplateConfigurePage(props: Props) {
  return (
    <TemplateConfigureView
      {...props}
      allowedRoles={[ROLES.ADMIN]}
      backHref="/admin/template-library"
    />
  );
}
