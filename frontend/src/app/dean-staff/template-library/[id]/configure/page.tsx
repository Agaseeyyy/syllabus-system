import { ROLES } from "@/shared/constants/roles";
import {
  TemplateConfigurePage,
  templateConfigureMetadata,
} from "@/app/_components/template-configure-page";

export const metadata = templateConfigureMetadata("SAM");

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
};

export default function Page(props: Props) {
  return (
    <TemplateConfigurePage
      {...props}
      allowedRoles={[ROLES.STAFF]}
      backHref="/dean-staff/template-library"
    />
  );
}
