import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/lib/auth/role";
import { AppSidebarChair } from "@/shared/components/layouts/app-sidebar-chair";
import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function ProgramChairLayout({
  children,
}: Props) {
  const session = await requireUser();

  if (!isRoleGuardDisabled() && session.user.role !== ROLES.PC) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <SidebarProvider
      defaultOpen={false}
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebarChair variant="inset" />
      <SidebarInset>
        <ConditionalSiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
