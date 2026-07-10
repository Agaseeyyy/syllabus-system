import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/lib/auth/role";
import { AppSidebarDeanStaff } from "@/shared/components/layouts/app-sidebar-dean-staff";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function DeanStaffLayout({ children }: Props) {
  const session = await requireUser();

  if (!isRoleGuardDisabled() && session.user.role !== ROLES.STAFF) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <AppSidebarDeanStaff variant="inset" />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
