import { requireUser } from "@/modules/auth";
import { ROLES } from "@/shared/constants/roles";
import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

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
