import { ROLES } from "@/shared/constants/roles";
import {
  TemplateConfigurePage,
  templateConfigureMetadata,
} from "@/app/_components/template-configure-page";

export const metadata = templateConfigureMetadata("Admin");

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
};

export default function AdminTemplateConfigurePage(props: Props) {
  return (
    <TemplateConfigurePage
      {...props}
      allowedRoles={[ROLES.ADMIN]}
      backHref="/admin/template-library"
    />
  );
}
