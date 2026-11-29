import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default function CreateSyllabusLayout({ children }: Props) {
  return (
    <ProfileDialogProvider>
      <SidebarProvider defaultOpen={false}>
        <InstructorSidebar />
        <SidebarInset className="overflow-hidden">{children}</SidebarInset>
      </SidebarProvider>
    </ProfileDialogProvider>
  );
}
