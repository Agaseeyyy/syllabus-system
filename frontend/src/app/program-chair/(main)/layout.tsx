import { Suspense } from "react";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { ProgramChairSidebar } from "@/shared/components/layouts/sidebar-program-chair";
import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The badge count is per actor, so the sidebar streams while the shell prerenders.
async function ProgramChairSidebarWithQueue() {
  const queue = await getReviewQueue({ pageSize: 1 }).catch(() => null);
  const pendingCount = queue?.ok ? queue.data.stats.pendingCount : 0;

  return <ProgramChairSidebar variant="inset" pendingCount={pendingCount} />;
}

export default function ProgramChairLayout({ children }: Props) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <Suspense fallback={<ProgramChairSidebar variant="inset" />}>
        <ProgramChairSidebarWithQueue />
      </Suspense>
      <SidebarInset className="overflow-x-hidden">
        <ConditionalSiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
