import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function TemplateWorkspaceLayout({ children }: Props) {
  const queue = await getPrintQueue({ pageSize: 1 }).catch(() => null);
  const printQueueCount = queue?.ok ? queue.data.pendingCheck : 0;

  return (
    <SidebarProvider defaultOpen={false}>
      <DeanStaffSidebar printQueueCount={printQueueCount} />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
