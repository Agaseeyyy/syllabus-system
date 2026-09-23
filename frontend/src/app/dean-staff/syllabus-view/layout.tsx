import { Suspense } from "react";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The badge count is per actor, so the sidebar streams while the shell prerenders.
async function DeanStaffSidebarWithQueue() {
  const queue = await getPrintQueue({ pageSize: 1 }).catch(() => null);

  return (
    <DeanStaffSidebar
      variant="inset"
      printQueueCount={queue?.ok ? queue.data.pendingCheck : 0}
    />
  );
}

export default function StaffSyllabusViewLayout({ children }: Props) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <Suspense fallback={<DeanStaffSidebar variant="inset" />}>
        <DeanStaffSidebarWithQueue />
      </Suspense>
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
