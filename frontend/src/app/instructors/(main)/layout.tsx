import { redirect } from "next/navigation";
import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SiteHeader } from "@/shared/components/layouts/site-header";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default async function InstructorLayout({ children }: Props) {
  const session = await requireUser();

  if (
    !isRoleGuardDisabled() &&
    session.user.role !== ROLES.INSTRUCTOR &&
    session.user.role !== ROLES.ADMIN
  ) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <SidebarProvider
      style={
        {
          // "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <InstructorSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
