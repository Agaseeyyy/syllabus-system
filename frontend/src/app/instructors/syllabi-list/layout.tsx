import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function CreateSyllabusLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <InstructorSidebar />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
