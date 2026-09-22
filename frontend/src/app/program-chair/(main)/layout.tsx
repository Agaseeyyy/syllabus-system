import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { ProgramChairSidebar } from "@/shared/components/layouts/sidebar-program-chair";
import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default async function ProgramChairLayout({
  children,
}: Props) {
  const session = await requireUser();

  if (
    !isRoleGuardDisabled() &&
    session.user.role !== ROLES.PC &&
    session.user.role !== ROLES.ADMIN
  ) {
    redirect(redirectByRole(session.user.role));
  }

  const queue = await getReviewQueue({ pageSize: 1 }).catch(() => null);
  const pendingCount = queue?.ok ? queue.data.stats.pendingCount : 0;

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <ProgramChairSidebar variant="inset" pendingCount={pendingCount} />
      <SidebarInset className="overflow-x-hidden">
        <ConditionalSiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
