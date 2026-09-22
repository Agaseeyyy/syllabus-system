import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function RepositoryDetailLayout({ children }: Props) {
  await requireUser([ROLES.STAFF]);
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
      <DeanStaffSidebar
        variant="inset"
        printQueueCount={queue.ok ? queue.data.pendingCheck : 0}
      />
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}
