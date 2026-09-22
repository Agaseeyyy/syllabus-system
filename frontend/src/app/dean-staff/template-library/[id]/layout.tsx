import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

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
