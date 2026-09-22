import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default async function DeanStaffLayout({ children }: Props) {
  const session = await requireUser();

  if (
    !isRoleGuardDisabled() &&
    session.user.role !== ROLES.STAFF &&
    session.user.role !== ROLES.ADMIN
  ) {
    redirect(redirectByRole(session.user.role));
  }

  const queue = await getPrintQueue({ pageSize: 1 });

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <DeanStaffSidebar variant="inset" printQueueCount={queue.ok ? queue.data.pendingCheck : 0} />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
