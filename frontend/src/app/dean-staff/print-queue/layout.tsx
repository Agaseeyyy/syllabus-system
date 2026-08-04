import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function PrintQueueWorkspaceLayout({ children }: Props) {
  const queue = await getPrintQueue();

  return (
    <SidebarProvider defaultOpen={false}>
      <DeanStaffSidebar printQueueCount={queue.ok ? queue.data.length : 0} />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
