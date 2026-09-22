import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default async function CreateSyllabusLayout({ children }: Props) {
  await requireUser([ROLES.INSTRUCTOR]);

  return (
    <SidebarProvider defaultOpen={false}>
      <InstructorSidebar />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
