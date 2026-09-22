import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default async function StaffSyllabusViewLayout({ children }: Props) {
  await requireUser([ROLES.STAFF]);
  const queue = await getPrintQueue({ pageSize: 1 }).catch(() => null);

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 18)",
        } as React.CSSProperties
      }
    >
      <DeanStaffSidebar
        variant="inset"
        printQueueCount={queue?.ok ? queue.data.pendingCheck : 0}
      />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
