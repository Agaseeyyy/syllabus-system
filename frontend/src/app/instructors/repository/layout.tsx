import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function CreateRepositoryLayout({ children }: Props) {
  return (
    <SidebarProvider>
      <InstructorSidebar />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
