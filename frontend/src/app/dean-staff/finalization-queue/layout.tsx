import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getFinalizationQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function ReviewWorkspaceLayout({ children }: Props) {
  const queue = await getFinalizationQueue();

  return (
    <SidebarProvider defaultOpen={false}>
      <DeanStaffSidebar finalizationCount={queue.ok ? queue.data.length : 0} />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
