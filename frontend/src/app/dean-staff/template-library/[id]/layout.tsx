import { Suspense } from "react";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The badge count is per actor, so the sidebar streams while the shell prerenders.
async function DeanStaffSidebarWithQueue() {
  const queue = await getPrintQueue({ pageSize: 1 }).catch(() => null);

  return (
    <DeanStaffSidebar
      printQueueCount={queue?.ok ? queue.data.pendingCheck : 0}
    />
  );
}

export default function TemplateWorkspaceLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <Suspense fallback={<DeanStaffSidebar />}>
        <DeanStaffSidebarWithQueue />
      </Suspense>
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
