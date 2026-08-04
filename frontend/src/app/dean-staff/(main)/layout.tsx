import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES, redirectByRole, isRoleGuardDisabled } from "@/lib/auth/role";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getFinalizationQueue } from "@/modules/review/data/get-finalization-queue";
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

  const queue = await getFinalizationQueue();

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <DeanStaffSidebar variant="inset" finalizationCount={queue.ok ? queue.data.length : 0} />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
