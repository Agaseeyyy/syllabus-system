import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function AdminLayout({ children }: Props) {
  const session = await requireUser();

  if (!isRoleGuardDisabled() && session.user.role !== ROLES.ADMIN) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AdminSidebar variant="inset" />
      <SidebarInset className="overflow-x-hidden">
        <ConditionalSiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
