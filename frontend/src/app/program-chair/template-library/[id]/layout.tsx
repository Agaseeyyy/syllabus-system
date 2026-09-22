import { ProgramChairSidebar } from "@/shared/components/layouts/sidebar-program-chair";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function TemplateWorkspaceLayout({ children }: Props) {
  const queue = await getReviewQueue({ pageSize: 1 }).catch(() => null);
  const pendingCount = queue?.ok ? queue.data.stats.pendingCount : 0;

  return (
    <SidebarProvider defaultOpen={false}>
      <ProgramChairSidebar pendingCount={pendingCount} />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
