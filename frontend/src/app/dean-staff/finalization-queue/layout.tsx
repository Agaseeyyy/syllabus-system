import { DeanStaffSidebar } from "@/shared/components/layouts/sidebar-dean-staff";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function ReviewWorkspaceLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <DeanStaffSidebar />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
