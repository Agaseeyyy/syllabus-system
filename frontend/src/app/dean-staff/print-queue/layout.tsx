import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function PrintQueueWorkspaceLayout({ children }: Props) {
  await requireUser([ROLES.STAFF]);
  const queue = await getPrintQueue({ pageSize: 1 });

  return (
    <SidebarProvider defaultOpen={false}>
      <DeanStaffSidebar printQueueCount={queue.ok ? queue.data.pendingCheck : 0} />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
