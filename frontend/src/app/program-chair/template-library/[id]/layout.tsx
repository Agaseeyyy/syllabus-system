import { Suspense } from "react";
import { ProgramChairSidebar } from "@/shared/components/layouts/sidebar-program-chair";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { getProfileGate } from "@/modules/profile/lib/get-profile-gate";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

// The badge count is per actor, so the sidebar streams while the shell prerenders.
async function ProgramChairSidebarWithQueue() {
  const queue = await getReviewQueue({ pageSize: 1 }).catch(() => null);

  return (
    <ProgramChairSidebar
      pendingCount={queue?.ok ? queue.data.stats.pendingCount : 0}
    />
  );
}

export default async function TemplateWorkspaceLayout({ children }: Props) {
  const profile = await getProfileGate();
  return (
    <ProfileDialogProvider profile={profile}>
      <SidebarProvider defaultOpen={false}>
        <Suspense fallback={<ProgramChairSidebar />}>
          <ProgramChairSidebarWithQueue />
        </Suspense>
        <SidebarInset className="overflow-hidden">{children}</SidebarInset>
      </SidebarProvider>
    </ProfileDialogProvider>
  );
}
