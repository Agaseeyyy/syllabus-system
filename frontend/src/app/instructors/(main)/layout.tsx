import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/lib/auth/role";
import { AppSidebar } from "@/shared/components/layouts/app-sidebar";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";
type Props = {
  children: React.ReactNode;
};

export default async function InstructorLayout({ children }: Props) {
  const session = await requireUser();

  if (!isRoleGuardDisabled() && session.user.role !== ROLES.INSTRUCTOR) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <SidebarProvider
      style={
        {
          // "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
